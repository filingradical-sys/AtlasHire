import crypto from 'node:crypto';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  CandidateRowWithDocs,
  JobApplicationFullRecord,
  PortalUserRecord,
  StoredDocumentMeta,
} from './queries.ts';

const CANDIDATE_DOCS_BUCKET = 'candidate-docs';

interface StoredSupabaseDocMeta extends StoredDocumentMeta {
  storagePath: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedKeySignature = '';

function sanitizeStorageFileName(raw: string): string {
  const base = path.basename(raw || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 100) || 'document';
}

export function isSupabaseConfigured(): boolean {
  const rawUrl = (process.env['SUPABASE_URL'] || '').trim();
  const key = (process.env['SUPABASE_SERVICE_ROLE_KEY'] || '').trim();
  if (!rawUrl || !key) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
  } catch {
    return false;
  }
}

function formatSupabaseError(err: unknown): string {
  if (err && typeof err === 'object') {
    const obj = err as { message?: unknown; code?: unknown };
    const msg = typeof obj.message === 'string' ? obj.message : '';
    const code = typeof obj.code === 'string' ? obj.code : '';
    if (msg.includes('relation') && msg.includes('does not exist')) {
      const match = msg.match(/relation "([^"]+)"/i);
      const tableLabel = match ? match[1] : 'required';
      return `The Supabase "${tableLabel}" table has not been created yet. Run the SQL setup snippet in your Supabase SQL Editor.`;
    }
    if (msg.toLowerCase().includes('bucket') && msg.toLowerCase().includes('not found')) {
      return 'The Supabase "candidate-docs" storage bucket has not been created yet. Run the SQL setup snippet in your Supabase SQL Editor.';
    }
    if (code === 'PGRST205') {
      const match = msg.match(/table '([^']+)'/i);
      const tableLabel = match ? match[1] : 'required';
      return `The Supabase "${tableLabel}" table was not found. Run the SQL setup snippet in your Supabase SQL Editor.`;
    }
    if (msg) return msg.slice(0, 200);
  }
  return err instanceof Error ? err.message : 'Supabase request failed.';
}

function getSupabaseClient(): SupabaseClient {
  const rawUrl = (process.env['SUPABASE_URL'] || '').trim();
  const key = (process.env['SUPABASE_SERVICE_ROLE_KEY'] || '').trim();
  if (!rawUrl || !key) {
    throw new Error('Supabase server credentials are not configured.');
  }
  const url = new URL(rawUrl).origin;
  const sig = `${url}|${key.slice(0, 8)}|${key.length}`;
  if (!cachedClient || cachedKeySignature !== sig) {
    cachedClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedKeySignature = sig;
  }
  return cachedClient;
}

function mapSupabaseRow(row: Record<string, unknown>): CandidateRowWithDocs {
  const rawDocs = Array.isArray(row.documents) ? row.documents : [];
  const documents: StoredDocumentMeta[] = rawDocs
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d) => ({
      id: typeof d.id === 'string' ? d.id : '',
      docType: (d.docType === 'photo' || d.docType === 'passport'
        ? d.docType
        : 'cv') as StoredDocumentMeta['docType'],
      fileName: typeof d.fileName === 'string' ? d.fileName : 'document',
      mimeType: typeof d.mimeType === 'string' ? d.mimeType : 'application/octet-stream',
      sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : 0,
      createdAt:
        typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
    }))
    .filter((d) => Boolean(d.id));

  return {
    id: String(row.id || ''),
    candidateCode: String(row.candidate_code || ''),
    fileName: String(row.file_name || ''),
    uploadedAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
    fullName: String(row.full_name || ''),
    jobTitle: String(row.job_title || ''),
    yearsExperience: String(row.years_experience || '0 years'),
    experienceYearsNum:
      typeof row.experience_years_num === 'number' ? row.experience_years_num : 0,
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    currentLocation: String(row.current_location || ''),
    skills: Array.isArray(row.skills) ? row.skills.map(String) : [],
    languages: Array.isArray(row.languages) ? row.languages.map(String) : [],
    education: String(row.education || ''),
    summary: String(row.summary || ''),
    targetCountries: Array.isArray(row.target_countries)
      ? row.target_countries.map(String)
      : [],
    status: String(row.status || 'New Application'),
    rawText: String(row.raw_text || ''),
    documents,
  };
}

export async function createCandidateSupabase(
  input: {
    id?: string;
    candidateCode?: string;
    fullName: string;
    phone: string;
    email: string;
    jobTitle: string;
    yearsExperience: string;
    experienceYearsNum: number;
    targetCountries: string[];
    currentLocation: string;
    skills: string[];
    languages: string[];
    education: string;
    summary: string;
    status: string;
    fileName: string;
    rawText?: string;
  },
  docs: Array<{
    docType: 'cv' | 'photo' | 'passport';
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64: string;
  }> = []
): Promise<{ id: string; candidateCode: string }> {
  const client = getSupabaseClient();
  const id = input.id || crypto.randomUUID();
  const candidateCode =
    input.candidateCode ||
    `CND-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

  const uploadedDocs: StoredSupabaseDocMeta[] = [];

  try {
    for (const doc of docs) {
      const docId = crypto.randomUUID();
      const safeName = sanitizeStorageFileName(doc.fileName);
      const storagePath = `${id}/${docId}-${safeName}`;
      const buffer = Buffer.from(doc.contentBase64, 'base64');

      const { error: uploadError } = await client.storage
        .from(CANDIDATE_DOCS_BUCKET)
        .upload(storagePath, buffer, {
          contentType: doc.mimeType,
          upsert: false,
        });

      if (uploadError) {
        throw uploadError;
      }

      uploadedDocs.push({
        id: docId,
        docType: doc.docType,
        fileName: safeName,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        storagePath,
        createdAt: new Date().toISOString(),
      });
    }

    const { error: insertError } = await client.from('candidates').insert({
      id,
      candidate_code: candidateCode,
      full_name: input.fullName,
      phone: input.phone,
      email: input.email,
      job_title: input.jobTitle,
      years_experience: input.yearsExperience,
      experience_years_num: input.experienceYearsNum,
      target_countries: input.targetCountries,
      current_location: input.currentLocation,
      skills: input.skills,
      languages: input.languages,
      education: input.education,
      summary: input.summary,
      status: input.status,
      file_name: input.fileName,
      raw_text: input.rawText || '',
      documents: uploadedDocs,
    });

    if (insertError) {
      throw insertError;
    }

    return { id, candidateCode };
  } catch (error) {
    // Clean up any uploaded storage files if the database insert failed
    if (uploadedDocs.length > 0) {
      await client.storage
        .from(CANDIDATE_DOCS_BUCKET)
        .remove(uploadedDocs.map((d) => d.storagePath))
        .catch(() => {});
    }
    console.error('Supabase createCandidate failed:', formatSupabaseError(error));
    throw new Error(formatSupabaseError(error), {
      cause: error,
    });
  }
}

export async function listCandidatesSupabase(): Promise<CandidateRowWithDocs[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('candidates')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return Array.isArray(data)
      ? data.map((row) => mapSupabaseRow(row as Record<string, unknown>))
      : [];
  } catch (error) {
    console.error('Supabase listCandidates failed:', formatSupabaseError(error));
    throw new Error(formatSupabaseError(error), { cause: error });
  }
}

export async function updateCandidateStatusSupabase(
  id: string,
  status: string
): Promise<boolean> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('candidates')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');

    if (error) throw error;
    return Array.isArray(data) && data.length > 0;
  } catch (error) {
    console.error('Supabase updateCandidateStatus failed:', formatSupabaseError(error));
    throw new Error(formatSupabaseError(error), { cause: error });
  }
}

export async function deleteCandidateSupabase(id: string): Promise<boolean> {
  try {
    const client = getSupabaseClient();
    const { data: existing, error: readErr } = await client
      .from('candidates')
      .select('id, documents')
      .eq('id', id)
      .maybeSingle();

    if (readErr) throw readErr;
    if (!existing) return false;

    const docs = Array.isArray(existing.documents)
      ? (existing.documents as StoredSupabaseDocMeta[])
      : [];
    const paths = docs
      .map((d) => (typeof d?.storagePath === 'string' ? d.storagePath : ''))
      .filter((p) => p && p.startsWith(`${id}/`));

    if (paths.length > 0) {
      await client.storage.from(CANDIDATE_DOCS_BUCKET).remove(paths).catch(() => {});
    }

    const { error: delErr } = await client.from('candidates').delete().eq('id', id);
    if (delErr) throw delErr;
    return true;
  } catch (error) {
    console.error('Supabase deleteCandidate failed:', formatSupabaseError(error));
    throw new Error(formatSupabaseError(error), { cause: error });
  }
}

export async function getCandidateDocumentSupabase(
  candidateId: string,
  docId: string
): Promise<{ fileName: string; mimeType: string; buffer: Buffer } | null> {
  try {
    const client = getSupabaseClient();
    const { data: row, error: readErr } = await client
      .from('candidates')
      .select('documents')
      .eq('id', candidateId)
      .maybeSingle();

    if (readErr) throw readErr;
    if (!row || !Array.isArray(row.documents)) return null;

    const target = (row.documents as StoredSupabaseDocMeta[]).find(
      (d) => d && d.id === docId
    );
    if (!target || typeof target.storagePath !== 'string' || !target.storagePath.startsWith(`${candidateId}/`)) {
      return null;
    }

    const { data: blob, error: downloadErr } = await client.storage
      .from(CANDIDATE_DOCS_BUCKET)
      .download(target.storagePath);

    if (downloadErr || !blob) return null;

    const arrayBuffer = await blob.arrayBuffer();
    return {
      fileName: sanitizeStorageFileName(target.fileName),
      mimeType: target.mimeType || 'application/octet-stream',
      buffer: Buffer.from(arrayBuffer),
    };
  } catch (error) {
    console.error('Supabase getCandidateDocument failed:', formatSupabaseError(error));
    throw new Error(formatSupabaseError(error), {
      cause: error,
    });
  }
}

// ---------- Supabase Portal Users & Job Applications ----------

const OPTIONAL_PORTAL_USER_COLS = new Set([
  'job_title',
  'years_experience',
  'skills',
  'languages',
  'education',
  'summary',
  'cv_file_name',
  'cv_mime_type',
  'updated_at',
]);

const OPTIONAL_JOB_APP_COLS = new Set([
  'city',
  'experience',
  'visa_status',
  'visa_note',
  'salary_benefits',
  'is_manual',
  'admin_notes',
  'updated_at',
]);

function extractMissingColumnFromError(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const obj = err as { code?: unknown; message?: unknown };
  const msg = typeof obj.message === 'string' ? obj.message : '';
  const pgrstMatch = msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
  if (pgrstMatch) return pgrstMatch[1];
  const pgMatch = msg.match(/column "([a-zA-Z0-9_]+)" of relation/i);
  if (pgMatch) return pgMatch[1];
  return null;
}

function inferFileNameFromStoragePath(storagePath: string): string {
  if (!storagePath) return 'cv.pdf';
  const base = path.basename(storagePath.split('?')[0] || 'cv.pdf');
  const withoutUuid = base.replace(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i,
    ''
  );
  return sanitizeStorageFileName(withoutUuid || base || 'cv.pdf');
}

function inferMimeTypeFromFileName(fileName: string): string {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

function extractFallbackMetaFromParsedText(text: string): {
  jobTitle: string;
  yearsExperience: string;
  skills: string[];
} {
  const firstLine = (text || '').split('\n')[0] || '';
  const match = firstLine.match(/^\[PROFILE\]\s*(.*)$/i);
  if (!match) return { jobTitle: '', yearsExperience: '', skills: [] };
  const parts = match[1].split('|').map((p) => p.trim());
  let jobTitle = '';
  let yearsExperience = '';
  let skills: string[] = [];
  for (const part of parts) {
    if (part.toLowerCase().startsWith('role:')) jobTitle = part.slice(5).trim();
    else if (part.toLowerCase().startsWith('exp:')) yearsExperience = part.slice(4).trim();
    else if (part.toLowerCase().startsWith('skills:')) {
      skills = part
        .slice(7)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return { jobTitle, yearsExperience, skills };
}

function mapPortalUserSupabase(row: Record<string, unknown>): PortalUserRecord {
  const cvUrl = String(row.cv_url || '');
  const rawFileName = String(row.cv_file_name || '');
  const cvFileName = rawFileName || (cvUrl ? inferFileNameFromStoragePath(cvUrl) : '');
  const rawMime = String(row.cv_mime_type || '');
  const cvMimeType = rawMime || (cvFileName ? inferMimeTypeFromFileName(cvFileName) : '');
  const parsedCvText = String(row.parsed_cv_text || '');
  const fallbackMeta = extractFallbackMetaFromParsedText(parsedCvText);

  return {
    id: String(row.id || ''),
    fullName: String(row.full_name || ''),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    passwordHash: String(row.password_hash || ''),
    jobTitle: String(row.job_title || fallbackMeta.jobTitle || ''),
    yearsExperience: String(row.years_experience || fallbackMeta.yearsExperience || ''),
    skills: Array.isArray(row.skills) ? row.skills.map(String) : fallbackMeta.skills,
    languages: Array.isArray(row.languages) ? row.languages.map(String) : [],
    education: String(row.education || ''),
    summary: String(row.summary || ''),
    cvUrl,
    cvFileName,
    cvMimeType,
    parsedCvText,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export async function createPortalUserSupabase(
  input: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    passwordHash: string;
    jobTitle: string;
    yearsExperience: string;
    skills: string[];
    languages: string[];
    education: string;
    summary: string;
    cvFileName: string;
    cvMimeType: string;
    parsedCvText: string;
  },
  cvDoc?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64: string;
  } | null
): Promise<PortalUserRecord> {
  const client = getSupabaseClient();
  let storagePath = '';
  let safeName = '';

  if (cvDoc) {
    safeName = sanitizeStorageFileName(cvDoc.fileName);
    storagePath = `portal-users/${input.id}/${crypto.randomUUID()}-${safeName}`;
    const buffer = Buffer.from(cvDoc.contentBase64, 'base64');

    const { error: uploadErr } = await client.storage
      .from(CANDIDATE_DOCS_BUCKET)
      .upload(storagePath, buffer, {
        contentType: cvDoc.mimeType,
        upsert: false,
      });
    if (uploadErr) {
      throw new Error(formatSupabaseError(uploadErr), { cause: uploadErr });
    }
  }

  try {
    const payload: Record<string, unknown> = {
      id: input.id,
      full_name: input.fullName,
      email: input.email.trim().toLowerCase(),
      phone: input.phone,
      password_hash: input.passwordHash,
      job_title: input.jobTitle,
      years_experience: input.yearsExperience,
      skills: input.skills,
      languages: input.languages,
      education: input.education,
      summary: input.summary,
      cv_url: storagePath,
      cv_file_name: safeName,
      cv_mime_type: cvDoc ? cvDoc.mimeType : '',
      parsed_cv_text: input.parsedCvText,
    };

    let enrichedHeaderAdded = false;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 12; attempt++) {
      const { data, error } = await client
        .from('portal_users')
        .insert(payload)
        .select('*')
        .single();

      if (!error) {
        return mapPortalUserSupabase(data as Record<string, unknown>);
      }

      const missingCol = extractMissingColumnFromError(error);
      if (missingCol && OPTIONAL_PORTAL_USER_COLS.has(missingCol) && missingCol in payload) {
        delete payload[missingCol];
        if (
          !enrichedHeaderAdded &&
          (missingCol === 'job_title' || missingCol === 'years_experience' || missingCol === 'skills') &&
          'parsed_cv_text' in payload
        ) {
          const headerParts = [
            input.jobTitle ? `Role: ${input.jobTitle}` : '',
            input.yearsExperience ? `Exp: ${input.yearsExperience}` : '',
            input.skills.length > 0 ? `Skills: ${input.skills.join(', ')}` : '',
          ].filter(Boolean);
          if (headerParts.length > 0) {
            payload.parsed_cv_text = `[PROFILE] ${headerParts.join(' | ')}\n${input.parsedCvText}`;
            enrichedHeaderAdded = true;
          }
        }
        lastError = error;
        continue;
      }

      lastError = error;
      break;
    }

    throw lastError;
  } catch (err) {
    if (storagePath) {
      await client.storage.from(CANDIDATE_DOCS_BUCKET).remove([storagePath]).catch(() => {});
    }
    throw new Error(formatSupabaseError(err), { cause: err });
  }
}

export async function updatePortalUserPasswordHashSupabase(
  portalUserId: string,
  passwordHash: string
): Promise<boolean> {
  const client = getSupabaseClient();
  const payload: Record<string, unknown> = {
    password_hash: passwordHash,
    updated_at: new Date().toISOString(),
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await client
      .from('portal_users')
      .update(payload)
      .eq('id', portalUserId)
      .select('id');

    if (!error) {
      return Array.isArray(data) && data.length > 0;
    }
    const missingCol = extractMissingColumnFromError(error);
    if (missingCol && OPTIONAL_PORTAL_USER_COLS.has(missingCol) && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    throw new Error(formatSupabaseError(error), { cause: error });
  }
  return false;
}

export async function findPortalUserByEmailSupabase(
  email: string
): Promise<PortalUserRecord | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('portal_users')
    .select('*')
    .eq('email', email.trim().toLowerCase())
    .maybeSingle();
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  return data ? mapPortalUserSupabase(data as Record<string, unknown>) : null;
}

export async function findPortalUserByIdSupabase(
  id: string
): Promise<PortalUserRecord | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('portal_users')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  return data ? mapPortalUserSupabase(data as Record<string, unknown>) : null;
}

export async function listPortalUsersSupabase(): Promise<PortalUserRecord[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('portal_users')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  return Array.isArray(data)
    ? data.map((r) => mapPortalUserSupabase(r as Record<string, unknown>))
    : [];
}

export async function getPortalUserCvDocumentSupabase(
  portalUserId: string
): Promise<{ fileName: string; mimeType: string; buffer: Buffer } | null> {
  const user = await findPortalUserByIdSupabase(portalUserId);
  if (!user || !user.cvUrl || !user.cvUrl.startsWith(`portal-users/${portalUserId}/`)) {
    return null;
  }
  const client = getSupabaseClient();
  const { data: blob, error } = await client.storage
    .from(CANDIDATE_DOCS_BUCKET)
    .download(user.cvUrl);
  if (error || !blob) return null;
  const resolvedName = user.cvFileName || inferFileNameFromStoragePath(user.cvUrl);
  return {
    fileName: sanitizeStorageFileName(resolvedName),
    mimeType: user.cvMimeType || inferMimeTypeFromFileName(resolvedName),
    buffer: Buffer.from(await blob.arrayBuffer()),
  };
}

function mapJobApplicationSupabase(
  row: Record<string, unknown>,
  owner?: PortalUserRecord
): JobApplicationFullRecord {
  return {
    id: String(row.id || ''),
    portalUserId: String(row.portal_user_id || ''),
    clientName: owner?.fullName || String(row.client_name || 'Client'),
    clientEmail: owner?.email || String(row.client_email || ''),
    clientPhone: owner?.phone || String(row.client_phone || ''),
    clientJobTitle: owner?.jobTitle || '',
    clientYearsExperience: owner?.yearsExperience || '',
    clientSkills: owner?.skills || [],
    clientParsedCvText: owner?.parsedCvText || '',
    clientCvUrl: owner?.cvUrl || String(row.cv_url || ''),
    clientCvFileName: owner?.cvFileName || '',
    company: String(row.company || ''),
    country: String(row.country || ''),
    city: String(row.city || ''),
    role: String(row.role || ''),
    experience: String(row.experience || ''),
    visaStatus: String(row.visa_status || 'Verify With Employer'),
    visaNote: String(row.visa_note || ''),
    salaryBenefits: String(row.salary_benefits || ''),
    hrEmail: String(row.hr_email || ''),
    applyUrl: String(row.apply_url || ''),
    status: String(row.status || 'Interested (Pending Admin Approval)'),
    adminNotes: String(row.admin_notes || ''),
    isManual: Boolean(row.is_manual),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
  };
}

export async function createJobApplicationSupabase(input: {
  id: string;
  portalUserId: string;
  company: string;
  country: string;
  city: string;
  role: string;
  experience: string;
  visaStatus: string;
  visaNote: string;
  salaryBenefits: string;
  hrEmail: string;
  applyUrl: string;
  status: string;
  adminNotes?: string;
  isManual?: boolean;
}): Promise<JobApplicationFullRecord> {
  const client = getSupabaseClient();
  const owner = await findPortalUserByIdSupabase(input.portalUserId);
  const payload: Record<string, unknown> = {
    id: input.id,
    portal_user_id: input.portalUserId,
    company: input.company,
    country: input.country,
    city: input.city,
    role: input.role,
    experience: input.experience,
    visa_status: input.visaStatus,
    visa_note: input.visaNote,
    salary_benefits: input.salaryBenefits,
    hr_email: input.hrEmail,
    apply_url: input.applyUrl,
    status: input.status,
    admin_notes: input.adminNotes || '',
    is_manual: Boolean(input.isManual),
  };

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const { data, error } = await client
      .from('job_applications')
      .insert(payload)
      .select('*')
      .single();
    if (!error) {
      return mapJobApplicationSupabase(data as Record<string, unknown>, owner || undefined);
    }
    const missingCol = extractMissingColumnFromError(error);
    if (missingCol && OPTIONAL_JOB_APP_COLS.has(missingCol) && missingCol in payload) {
      delete payload[missingCol];
      lastError = error;
      continue;
    }
    lastError = error;
    break;
  }

  throw new Error(formatSupabaseError(lastError), { cause: lastError });
}

export async function listJobApplicationsByUserSupabase(
  portalUserId: string,
  expectedEmail?: string
) {
  const safeUid = (portalUserId || '').trim();
  if (!safeUid) return [];
  const safeEmail = (expectedEmail || '').trim().toLowerCase();
  const client = getSupabaseClient();

  // Strictly filter at the database query level by the authenticated user's ID
  let { data, error } = await client
    .from('job_applications')
    .select('*')
    .eq('portal_user_id', safeUid)
    .order('created_at', { ascending: false });

  // Fallback only if the table uses 'user_id' instead of 'portal_user_id'
  if (error) {
    const missingCol = extractMissingColumnFromError(error);
    if (missingCol === 'portal_user_id') {
      const retry = await client
        .from('job_applications')
        .select('*')
        .eq('user_id', safeUid)
        .order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }
  }

  if (error) throw new Error(formatSupabaseError(error), { cause: error });

  // Defensive second-layer verification + strict server-side projection of redacted fields
  return (Array.isArray(data) ? data : [])
    .filter((r) => {
      const row = r as Record<string, unknown>;
      const ownerId = String(row.portal_user_id || row.user_id || '').trim();
      if (!ownerId || ownerId !== safeUid) return false;
      const rowEmail = String(row.client_email || row.user_email || '').trim().toLowerCase();
      if (safeEmail && rowEmail && rowEmail !== safeEmail) return false;
      return true;
    })
    .map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id || ''),
        portalUserId: String(row.portal_user_id || row.user_id || ''),
        company: String(row.company || ''),
        country: String(row.country || ''),
        city: String(row.city || ''),
        role: String(row.role || ''),
        status: String(row.status || 'Interested (Pending Admin Approval)'),
        adminNotes: String(row.admin_notes || ''),
        createdAt: String(row.created_at || new Date().toISOString()),
        updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
      };
    });
}

export async function listAllJobApplicationsAdminSupabase(): Promise<JobApplicationFullRecord[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('job_applications')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  const users = await listPortalUsersSupabase();
  const userMap = new Map(users.map((u) => [u.id, u]));
  return (Array.isArray(data) ? data : []).map((r) => {
    const row = r as Record<string, unknown>;
    return mapJobApplicationSupabase(row, userMap.get(String(row.portal_user_id || '')));
  });
}

export async function getJobApplicationByIdSupabase(
  id: string
): Promise<JobApplicationFullRecord | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('job_applications')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  if (!data) return null;
  const row = data as Record<string, unknown>;
  const owner = await findPortalUserByIdSupabase(String(row.portal_user_id || ''));
  return mapJobApplicationSupabase(row, owner || undefined);
}

export async function updateJobApplicationSupabase(
  id: string,
  patch: { status?: string; adminNotes?: string; hrEmail?: string; applyUrl?: string }
): Promise<boolean> {
  const client = getSupabaseClient();
  const updateObj: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof patch.status === 'string') updateObj.status = patch.status;
  if (typeof patch.adminNotes === 'string') updateObj.admin_notes = patch.adminNotes;
  if (typeof patch.hrEmail === 'string') updateObj.hr_email = patch.hrEmail;
  if (typeof patch.applyUrl === 'string') updateObj.apply_url = patch.applyUrl;

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data, error } = await client
      .from('job_applications')
      .update(updateObj)
      .eq('id', id)
      .select('id');
    if (!error) return Array.isArray(data) && data.length > 0;
    const missingCol = extractMissingColumnFromError(error);
    if (missingCol && OPTIONAL_JOB_APP_COLS.has(missingCol) && missingCol in updateObj) {
      delete updateObj[missingCol];
      lastError = error;
      continue;
    }
    lastError = error;
    break;
  }
  throw new Error(formatSupabaseError(lastError), { cause: lastError });
}

export async function deleteJobApplicationSupabase(id: string): Promise<boolean> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('job_applications')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  return Array.isArray(data) && data.length > 0;
}

// ---------- Supabase B2B Portal Inquiries ----------

export function isSupabaseTableMissing(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const obj = err as { code?: unknown; message?: unknown; cause?: unknown };
  const code = typeof obj.code === 'string' ? obj.code : '';
  const msg = typeof obj.message === 'string' ? obj.message : '';
  if (code === 'PGRST205' || code === '42P01') return true;
  if (msg.includes('has not been created yet') || msg.includes('was not found')) return true;
  if (msg.includes('does not exist') && msg.includes('relation')) return true;
  if (obj.cause && obj.cause !== err) return isSupabaseTableMissing(obj.cause);
  return false;
}

function mapPortalInquirySupabase(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    packageId: String(row.package_id || 'starter'),
    packageName: String(row.package_name || ''),
    priceUsd: typeof row.price_usd === 'number' ? row.price_usd : Number(row.price_usd) || 0,
    businessName: String(row.business_name || ''),
    contactPerson: String(row.contact_person || ''),
    whatsapp: String(row.whatsapp || ''),
    email: String(row.email || ''),
    targetCountry: String(row.target_country || ''),
    notes: String(row.notes || ''),
    status: String(row.status || 'New Lead'),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
  };
}

export async function createPortalInquirySupabase(input: {
  id: string;
  packageId: string;
  packageName: string;
  priceUsd: number;
  businessName: string;
  contactPerson: string;
  whatsapp: string;
  email: string;
  targetCountry: string;
  notes?: string;
}) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('portal_inquiries')
    .insert({
      id: input.id,
      package_id: input.packageId,
      package_name: input.packageName,
      price_usd: input.priceUsd,
      business_name: input.businessName,
      contact_person: input.contactPerson,
      whatsapp: input.whatsapp,
      email: input.email.trim().toLowerCase(),
      target_country: input.targetCountry,
      notes: input.notes || '',
      status: 'New Lead',
    })
    .select('*')
    .single();
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  return mapPortalInquirySupabase(data as Record<string, unknown>);
}

export async function listPortalInquiriesSupabase() {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('portal_inquiries')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  return (Array.isArray(data) ? data : []).map((r) =>
    mapPortalInquirySupabase(r as Record<string, unknown>)
  );
}

export async function updatePortalInquiryStatusSupabase(
  id: string,
  status: string
): Promise<boolean> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('portal_inquiries')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  return Array.isArray(data) && data.length > 0;
}

export async function deletePortalInquirySupabase(id: string): Promise<boolean> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('portal_inquiries')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) throw new Error(formatSupabaseError(error), { cause: error });
  return Array.isArray(data) && data.length > 0;
}

