import crypto from 'node:crypto';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appSettings,
  candidateDocuments,
  candidates,
  jobApplications,
  portalInquiries,
  portalUserDocuments,
  portalUsers,
  users,
} from './schema.ts';

const SETTING_ADMIN_PIN_HASH = 'admin_pin_hash';
const SETTING_AGENCY_BRANDING = 'agency_branding';

export interface StoredDocumentMeta {
  id: string;
  docType: 'cv' | 'photo' | 'passport';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface CandidateRowWithDocs {
  id: string;
  candidateCode: string;
  fileName: string;
  uploadedAt: string;
  updatedAt: string;
  fullName: string;
  jobTitle: string;
  yearsExperience: string;
  experienceYearsNum: number;
  email: string;
  phone: string;
  currentLocation: string;
  skills: string[];
  languages: string[];
  education: string;
  summary: string;
  targetCountries: string[];
  status: string;
  rawText: string;
  documents: StoredDocumentMeta[];
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  initialAdminEmail: string
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const isInitialAdmin =
      Boolean(initialAdminEmail) &&
      normalizedEmail === initialAdminEmail.trim().toLowerCase();

    const result = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        role: isInitialAdmin ? 'admin' : 'member',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          ...(isInitialAdmin ? { role: 'admin' } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getAdminPinHash(): Promise<string | null> {
  try {
    const rows = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, SETTING_ADMIN_PIN_HASH))
      .limit(1);
    return rows[0]?.value ?? null;
  } catch (error) {
    console.error('Failed to read admin PIN hash:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function saveAdminPinHashIfUnset(hash: string): Promise<boolean> {
  try {
    const inserted = await db
      .insert(appSettings)
      .values({
        key: SETTING_ADMIN_PIN_HASH,
        value: hash,
        updatedAt: new Date(),
      })
      .onConflictDoNothing({ target: appSettings.key })
      .returning({ key: appSettings.key });
    return inserted.length > 0;
  } catch (error) {
    console.error('Failed to save admin PIN hash:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getAgencyBrandingSetting(): Promise<Record<string, unknown> | null> {
  try {
    const rows = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, SETTING_AGENCY_BRANDING))
      .limit(1);
    if (!rows[0]?.value) return null;
    const parsed = JSON.parse(rows[0].value);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch (error) {
    console.error('Failed to read agency branding:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function saveAgencyBrandingSetting(
  branding: Record<string, unknown>
): Promise<void> {
  try {
    const serialized = JSON.stringify(branding);
    await db
      .insert(appSettings)
      .values({
        key: SETTING_AGENCY_BRANDING,
        value: serialized,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: serialized,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Failed to save agency branding:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getAppSettingJson(
  key: string
): Promise<Record<string, unknown> | null> {
  try {
    const rows = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, key))
      .limit(1);
    if (!rows[0]?.value) return null;
    const parsed = JSON.parse(rows[0].value);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch (error) {
    console.error('Failed to read app setting:', error);
    return null;
  }
}

export async function saveAppSettingJson(
  key: string,
  value: Record<string, unknown>
): Promise<void> {
  try {
    const serialized = JSON.stringify(value);
    await db
      .insert(appSettings)
      .values({
        key,
        value: serialized,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: serialized,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Failed to save app setting:', error);
  }
}

export async function createCandidateWithDocuments(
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
    createdByUid?: number | null;
  },
  docs: Array<{
    docType: 'cv' | 'photo' | 'passport';
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64: string;
  }> = []
): Promise<{ id: string; candidateCode: string }> {
  try {
    const id = input.id || crypto.randomUUID();
    const candidateCode =
      input.candidateCode ||
      `CND-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;

    await db.transaction(async (tx) => {
      await tx.insert(candidates).values({
        id,
        candidateCode,
        fullName: input.fullName,
        phone: input.phone,
        email: input.email,
        jobTitle: input.jobTitle,
        yearsExperience: input.yearsExperience,
        experienceYearsNum: input.experienceYearsNum,
        targetCountries: input.targetCountries,
        currentLocation: input.currentLocation,
        skills: input.skills,
        languages: input.languages,
        education: input.education,
        summary: input.summary,
        status: input.status,
        fileName: input.fileName,
        rawText: input.rawText || '',
        createdByUid: input.createdByUid ?? null,
      });

      if (docs.length > 0) {
        await tx.insert(candidateDocuments).values(
          docs.map((doc) => ({
            id: crypto.randomUUID(),
            candidateId: id,
            docType: doc.docType,
            fileName: doc.fileName,
            mimeType: doc.mimeType,
            sizeBytes: doc.sizeBytes,
            contentBase64: doc.contentBase64,
          }))
        );
      }
    });

    return { id, candidateCode };
  } catch (error) {
    console.error('Failed to insert candidate:', error);
    throw new Error('Could not save candidate record. Please try again.', {
      cause: error,
    });
  }
}

export async function listCandidatesWithDocMeta(): Promise<CandidateRowWithDocs[]> {
  try {
    const rows = await db
      .select()
      .from(candidates)
      .orderBy(desc(candidates.createdAt));

    if (rows.length === 0) return [];

    const candidateIds = rows.map((r) => r.id);
    const docRows = await db
      .select({
        id: candidateDocuments.id,
        candidateId: candidateDocuments.candidateId,
        docType: candidateDocuments.docType,
        fileName: candidateDocuments.fileName,
        mimeType: candidateDocuments.mimeType,
        sizeBytes: candidateDocuments.sizeBytes,
        createdAt: candidateDocuments.createdAt,
      })
      .from(candidateDocuments)
      .where(inArray(candidateDocuments.candidateId, candidateIds));

    const docsByCandidate = new Map<string, StoredDocumentMeta[]>();
    for (const d of docRows) {
      const list = docsByCandidate.get(d.candidateId) || [];
      list.push({
        id: d.id,
        docType:
          d.docType === 'photo' || d.docType === 'passport' ? d.docType : 'cv',
        fileName: d.fileName,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        createdAt: d.createdAt.toISOString(),
      });
      docsByCandidate.set(d.candidateId, list);
    }

    return rows.map((r) => ({
      id: r.id,
      candidateCode: r.candidateCode,
      fileName: r.fileName,
      uploadedAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      fullName: r.fullName,
      jobTitle: r.jobTitle,
      yearsExperience: r.yearsExperience,
      experienceYearsNum: r.experienceYearsNum,
      email: r.email,
      phone: r.phone,
      currentLocation: r.currentLocation,
      skills: Array.isArray(r.skills) ? r.skills : [],
      languages: Array.isArray(r.languages) ? r.languages : [],
      education: r.education,
      summary: r.summary,
      targetCountries: Array.isArray(r.targetCountries) ? r.targetCountries : [],
      status: r.status,
      rawText: r.rawText,
      documents: docsByCandidate.get(r.id) || [],
    }));
  } catch (error) {
    console.error('Failed to list candidates:', error);
    throw new Error('Could not load candidates from the database.', {
      cause: error,
    });
  }
}

export async function updateCandidateStatus(
  id: string,
  status: string
): Promise<boolean> {
  try {
    const updated = await db
      .update(candidates)
      .set({ status, updatedAt: new Date() })
      .where(eq(candidates.id, id))
      .returning({ id: candidates.id });
    return updated.length > 0;
  } catch (error) {
    console.error('Failed to update candidate status:', error);
    throw new Error('Could not update candidate status.', { cause: error });
  }
}

export async function deleteCandidateById(id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(candidates)
      .where(eq(candidates.id, id))
      .returning({ id: candidates.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete candidate:', error);
    throw new Error('Could not delete candidate.', { cause: error });
  }
}

export async function getCandidateDocument(candidateId: string, docId: string) {
  try {
    const rows = await db
      .select()
      .from(candidateDocuments)
      .where(eq(candidateDocuments.id, docId))
      .limit(1);
    const doc = rows[0];
    if (!doc || doc.candidateId !== candidateId) return null;
    return doc;
  } catch (error) {
    console.error('Failed to fetch candidate document:', error);
    throw new Error('Could not retrieve document.', { cause: error });
  }
}

// ---------- Portal Users (Registered Job Searchers / Clients) ----------

export interface PortalUserRecord {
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
  cvUrl: string;
  cvFileName: string;
  cvMimeType: string;
  parsedCvText: string;
  createdAt: string;
}

export interface JobApplicationFullRecord {
  id: string;
  portalUserId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  clientJobTitle: string;
  clientYearsExperience: string;
  clientSkills: string[];
  clientParsedCvText: string;
  clientCvUrl: string;
  clientCvFileName: string;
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
  adminNotes: string;
  isManual: boolean;
  createdAt: string;
  updatedAt: string;
}

function mapPortalUserRow(r: typeof portalUsers.$inferSelect): PortalUserRecord {
  return {
    id: r.id,
    fullName: r.fullName,
    email: r.email,
    phone: r.phone,
    passwordHash: r.passwordHash,
    jobTitle: r.jobTitle,
    yearsExperience: r.yearsExperience,
    skills: Array.isArray(r.skills) ? r.skills : [],
    languages: Array.isArray(r.languages) ? r.languages : [],
    education: r.education,
    summary: r.summary,
    cvUrl: r.cvUrl,
    cvFileName: r.cvFileName,
    cvMimeType: r.cvMimeType,
    parsedCvText: r.parsedCvText,
    createdAt: r.createdAt.toISOString(),
  };
}

export async function createPortalUserSql(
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
    cvUrl: string;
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
  try {
    const normalizedEmail = input.email.trim().toLowerCase();
    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(portalUsers)
        .values({
          id: input.id,
          fullName: input.fullName,
          email: normalizedEmail,
          phone: input.phone,
          passwordHash: input.passwordHash,
          jobTitle: input.jobTitle,
          yearsExperience: input.yearsExperience,
          skills: input.skills,
          languages: input.languages,
          education: input.education,
          summary: input.summary,
          cvUrl: cvDoc ? input.cvUrl : '',
          cvFileName: cvDoc ? input.cvFileName : '',
          cvMimeType: cvDoc ? input.cvMimeType : '',
          parsedCvText: input.parsedCvText,
        })
        .returning();

      if (cvDoc) {
        await tx.insert(portalUserDocuments).values({
          portalUserId: input.id,
          fileName: cvDoc.fileName,
          mimeType: cvDoc.mimeType,
          sizeBytes: cvDoc.sizeBytes,
          contentBase64: cvDoc.contentBase64,
        });
      }

      return inserted[0];
    });
    return mapPortalUserRow(created);
  } catch (error) {
    console.error('Failed to create portal user:', error);
    throw new Error('Could not create account. Please try again.', { cause: error });
  }
}

export async function findPortalUserByEmailSql(
  email: string
): Promise<PortalUserRecord | null> {
  try {
    const rows = await db
      .select()
      .from(portalUsers)
      .where(eq(portalUsers.email, email.trim().toLowerCase()))
      .limit(1);
    return rows[0] ? mapPortalUserRow(rows[0]) : null;
  } catch (error) {
    console.error('Failed to find portal user by email:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function findPortalUserByIdSql(
  id: string
): Promise<PortalUserRecord | null> {
  try {
    const rows = await db
      .select()
      .from(portalUsers)
      .where(eq(portalUsers.id, id))
      .limit(1);
    return rows[0] ? mapPortalUserRow(rows[0]) : null;
  } catch (error) {
    console.error('Failed to find portal user by id:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function listPortalUsersSql(): Promise<PortalUserRecord[]> {
  try {
    const rows = await db
      .select()
      .from(portalUsers)
      .orderBy(desc(portalUsers.createdAt));
    return rows.map(mapPortalUserRow);
  } catch (error) {
    console.error('Failed to list portal users:', error);
    throw new Error('Could not load registered clients.', { cause: error });
  }
}

export async function getPortalUserCvDocumentSql(portalUserId: string) {
  try {
    const rows = await db
      .select()
      .from(portalUserDocuments)
      .where(eq(portalUserDocuments.portalUserId, portalUserId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch portal user CV:', error);
    throw new Error('Could not retrieve CV document.', { cause: error });
  }
}

export async function updatePortalUserPasswordHashSql(
  portalUserId: string,
  passwordHash: string
): Promise<boolean> {
  try {
    const updated = await db
      .update(portalUsers)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(portalUsers.id, portalUserId))
      .returning({ id: portalUsers.id });
    return updated.length > 0;
  } catch (error) {
    console.error('Failed to update portal user password:', error);
    throw new Error('Could not update user password.', { cause: error });
  }
}

export async function createJobApplicationSql(input: {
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
  try {
    const inserted = await db
      .insert(jobApplications)
      .values({
        id: input.id,
        portalUserId: input.portalUserId,
        company: input.company,
        country: input.country,
        city: input.city,
        role: input.role,
        experience: input.experience,
        visaStatus: input.visaStatus,
        visaNote: input.visaNote,
        salaryBenefits: input.salaryBenefits,
        hrEmail: input.hrEmail,
        applyUrl: input.applyUrl,
        status: input.status,
        adminNotes: input.adminNotes || '',
        isManual: input.isManual ? 1 : 0,
      })
      .returning();

    const row = inserted[0];
    const owner = await findPortalUserByIdSql(row.portalUserId);
    return {
      id: row.id,
      portalUserId: row.portalUserId,
      clientName: owner?.fullName || 'Client',
      clientEmail: owner?.email || '',
      clientPhone: owner?.phone || '',
      clientJobTitle: owner?.jobTitle || '',
      clientYearsExperience: owner?.yearsExperience || '',
      clientSkills: owner?.skills || [],
      clientParsedCvText: owner?.parsedCvText || '',
      clientCvUrl: owner?.cvUrl || '',
      clientCvFileName: owner?.cvFileName || '',
      company: row.company,
      country: row.country,
      city: row.city,
      role: row.role,
      experience: row.experience,
      visaStatus: row.visaStatus,
      visaNote: row.visaNote,
      salaryBenefits: row.salaryBenefits,
      hrEmail: row.hrEmail,
      applyUrl: row.applyUrl,
      status: row.status,
      adminNotes: row.adminNotes,
      isManual: Boolean(row.isManual),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to create job application:', error);
    throw new Error('Could not save job application.', { cause: error });
  }
}

export async function listJobApplicationsByUserSql(
  portalUserId: string
): Promise<Array<{
  id: string;
  portalUserId: string;
  company: string;
  country: string;
  city: string;
  role: string;
  status: string;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}>> {
  const safeUid = (portalUserId || '').trim();
  if (!safeUid) return [];
  try {
    const rows = await db
      .select({
        id: jobApplications.id,
        portalUserId: jobApplications.portalUserId,
        company: jobApplications.company,
        country: jobApplications.country,
        city: jobApplications.city,
        role: jobApplications.role,
        status: jobApplications.status,
        adminNotes: jobApplications.adminNotes,
        createdAt: jobApplications.createdAt,
        updatedAt: jobApplications.updatedAt,
      })
      .from(jobApplications)
      .where(eq(jobApplications.portalUserId, safeUid))
      .orderBy(desc(jobApplications.createdAt));

    return rows
      .filter((r) => r.portalUserId === safeUid)
      .map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      }));
  } catch (error) {
    console.error('Failed to list client applications:', error);
    throw new Error('Could not load applications.', { cause: error });
  }
}

export async function listAllJobApplicationsAdminSql(): Promise<JobApplicationFullRecord[]> {
  try {
    const rows = await db
      .select()
      .from(jobApplications)
      .orderBy(desc(jobApplications.createdAt));
    if (rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map((r) => r.portalUserId)));
    const userRows = await db
      .select()
      .from(portalUsers)
      .where(inArray(portalUsers.id, userIds));
    const userMap = new Map(userRows.map((u) => [u.id, mapPortalUserRow(u)]));

    return rows.map((row) => {
      const owner = userMap.get(row.portalUserId);
      return {
        id: row.id,
        portalUserId: row.portalUserId,
        clientName: owner?.fullName || 'Client',
        clientEmail: owner?.email || '',
        clientPhone: owner?.phone || '',
        clientJobTitle: owner?.jobTitle || '',
        clientYearsExperience: owner?.yearsExperience || '',
        clientSkills: owner?.skills || [],
        clientParsedCvText: owner?.parsedCvText || '',
        clientCvUrl: owner?.cvUrl || '',
        clientCvFileName: owner?.cvFileName || '',
        company: row.company,
        country: row.country,
        city: row.city,
        role: row.role,
        experience: row.experience,
        visaStatus: row.visaStatus,
        visaNote: row.visaNote,
        salaryBenefits: row.salaryBenefits,
        hrEmail: row.hrEmail,
        applyUrl: row.applyUrl,
        status: row.status,
        adminNotes: row.adminNotes,
        isManual: Boolean(row.isManual),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    console.error('Failed to list admin job applications:', error);
    throw new Error('Could not load applications.', { cause: error });
  }
}

export async function getJobApplicationByIdSql(
  id: string
): Promise<JobApplicationFullRecord | null> {
  try {
    const rows = await db
      .select()
      .from(jobApplications)
      .where(eq(jobApplications.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const owner = await findPortalUserByIdSql(row.portalUserId);
    return {
      id: row.id,
      portalUserId: row.portalUserId,
      clientName: owner?.fullName || 'Client',
      clientEmail: owner?.email || '',
      clientPhone: owner?.phone || '',
      clientJobTitle: owner?.jobTitle || '',
      clientYearsExperience: owner?.yearsExperience || '',
      clientSkills: owner?.skills || [],
      clientParsedCvText: owner?.parsedCvText || '',
      clientCvUrl: owner?.cvUrl || '',
      clientCvFileName: owner?.cvFileName || '',
      company: row.company,
      country: row.country,
      city: row.city,
      role: row.role,
      experience: row.experience,
      visaStatus: row.visaStatus,
      visaNote: row.visaNote,
      salaryBenefits: row.salaryBenefits,
      hrEmail: row.hrEmail,
      applyUrl: row.applyUrl,
      status: row.status,
      adminNotes: row.adminNotes,
      isManual: Boolean(row.isManual),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to fetch job application by id:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function updateJobApplicationSql(
  id: string,
  patch: { status?: string; adminNotes?: string; hrEmail?: string; applyUrl?: string }
): Promise<boolean> {
  try {
    const setObj: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof patch.status === 'string') setObj.status = patch.status;
    if (typeof patch.adminNotes === 'string') setObj.adminNotes = patch.adminNotes;
    if (typeof patch.hrEmail === 'string') setObj.hrEmail = patch.hrEmail;
    if (typeof patch.applyUrl === 'string') setObj.applyUrl = patch.applyUrl;

    const updated = await db
      .update(jobApplications)
      .set(setObj)
      .where(eq(jobApplications.id, id))
      .returning({ id: jobApplications.id });
    return updated.length > 0;
  } catch (error) {
    console.error('Failed to update job application:', error);
    throw new Error('Could not update application.', { cause: error });
  }
}

export async function deleteJobApplicationSql(id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(jobApplications)
      .where(eq(jobApplications.id, id))
      .returning({ id: jobApplications.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete job application:', error);
    throw new Error('Could not delete application.', { cause: error });
  }
}

// ---------- B2B Portal Licensing Inquiries ----------

export interface PortalInquiryRecord {
  id: string;
  packageId: string;
  packageName: string;
  priceUsd: number;
  businessName: string;
  contactPerson: string;
  whatsapp: string;
  email: string;
  targetCountry: string;
  notes: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export async function createPortalInquirySql(input: {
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
}): Promise<PortalInquiryRecord> {
  try {
    const now = new Date();
    const [row] = await db
      .insert(portalInquiries)
      .values({
        id: input.id,
        packageId: input.packageId,
        packageName: input.packageName,
        priceUsd: input.priceUsd,
        businessName: input.businessName,
        contactPerson: input.contactPerson,
        whatsapp: input.whatsapp,
        email: input.email.trim().toLowerCase(),
        targetCountry: input.targetCountry,
        notes: input.notes || '',
        status: 'New Lead',
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return {
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to create portal inquiry:', error);
    throw new Error('Could not save your inquiry right now.', { cause: error });
  }
}

export async function listPortalInquiriesSql(): Promise<PortalInquiryRecord[]> {
  try {
    const rows = await db
      .select()
      .from(portalInquiries)
      .orderBy(desc(portalInquiries.createdAt));

    return rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list portal inquiries:', error);
    throw new Error('Could not load B2B portal leads.', { cause: error });
  }
}

export async function updatePortalInquiryStatusSql(
  id: string,
  status: string
): Promise<boolean> {
  try {
    const updated = await db
      .update(portalInquiries)
      .set({ status, updatedAt: new Date() })
      .where(eq(portalInquiries.id, id))
      .returning({ id: portalInquiries.id });
    return updated.length > 0;
  } catch (error) {
    console.error('Failed to update portal inquiry status:', error);
    throw new Error('Could not update lead status.', { cause: error });
  }
}

export async function deletePortalInquirySql(id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(portalInquiries)
      .where(eq(portalInquiries.id, id))
      .returning({ id: portalInquiries.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete portal inquiry:', error);
    throw new Error('Could not delete lead.', { cause: error });
  }
}
