import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('member'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const candidates = pgTable('candidates', {
  id: text('id').primaryKey(),
  candidateCode: text('candidate_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  jobTitle: text('job_title').notNull(),
  yearsExperience: text('years_experience').notNull().default('0 years'),
  experienceYearsNum: integer('experience_years_num').notNull().default(0),
  targetCountries: jsonb('target_countries').$type<string[]>().notNull().default([]),
  currentLocation: text('current_location').notNull().default(''),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  languages: jsonb('languages').$type<string[]>().notNull().default([]),
  education: text('education').notNull().default(''),
  summary: text('summary').notNull().default(''),
  status: text('status').notNull().default('New Application'),
  fileName: text('file_name').notNull().default(''),
  rawText: text('raw_text').notNull().default(''),
  createdByUid: integer('created_by_uid').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const candidateDocuments = pgTable('candidate_documents', {
  id: text('id').primaryKey(),
  candidateId: text('candidate_id')
    .notNull()
    .references(() => candidates.id, { onDelete: 'cascade' }),
  docType: text('doc_type').notNull(), // 'cv' | 'photo' | 'passport'
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const candidatesRelations = relations(candidates, ({ many, one }) => ({
  documents: many(candidateDocuments),
  owner: one(users, {
    fields: [candidates.createdByUid],
    references: [users.id],
  }),
}));

export const candidateDocumentsRelations = relations(
  candidateDocuments,
  ({ one }) => ({
    candidate: one(candidates, {
      fields: [candidateDocuments.candidateId],
      references: [candidates.id],
    }),
  })
);

export const portalUsers = pgTable('portal_users', {
  id: text('id').primaryKey(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull().default(''),
  passwordHash: text('password_hash').notNull(),
  jobTitle: text('job_title').notNull().default(''),
  yearsExperience: text('years_experience').notNull().default(''),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  languages: jsonb('languages').$type<string[]>().notNull().default([]),
  education: text('education').notNull().default(''),
  summary: text('summary').notNull().default(''),
  cvUrl: text('cv_url').notNull().default(''),
  cvFileName: text('cv_file_name').notNull().default(''),
  cvMimeType: text('cv_mime_type').notNull().default(''),
  parsedCvText: text('parsed_cv_text').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const portalUserDocuments = pgTable('portal_user_documents', {
  portalUserId: text('portal_user_id')
    .primaryKey()
    .references(() => portalUsers.id, { onDelete: 'cascade' }),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const jobApplications = pgTable('job_applications', {
  id: text('id').primaryKey(),
  portalUserId: text('portal_user_id')
    .notNull()
    .references(() => portalUsers.id, { onDelete: 'cascade' }),
  company: text('company').notNull(),
  country: text('country').notNull().default(''),
  city: text('city').notNull().default(''),
  role: text('role').notNull(),
  experience: text('experience').notNull().default(''),
  visaStatus: text('visa_status').notNull().default('Verify With Employer'),
  visaNote: text('visa_note').notNull().default(''),
  salaryBenefits: text('salary_benefits').notNull().default(''),
  hrEmail: text('hr_email').notNull().default(''),
  applyUrl: text('apply_url').notNull().default(''),
  status: text('status').notNull().default('Interested (Pending Admin Approval)'),
  adminNotes: text('admin_notes').notNull().default(''),
  isManual: integer('is_manual').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const portalUsersRelations = relations(portalUsers, ({ many, one }) => ({
  applications: many(jobApplications),
  cvDocument: one(portalUserDocuments, {
    fields: [portalUsers.id],
    references: [portalUserDocuments.portalUserId],
  }),
}));

export const jobApplicationsRelations = relations(jobApplications, ({ one }) => ({
  portalUser: one(portalUsers, {
    fields: [jobApplications.portalUserId],
    references: [portalUsers.id],
  }),
}));

export const portalInquiries = pgTable('portal_inquiries', {
  id: text('id').primaryKey(),
  packageId: text('package_id').notNull(), // 'starter' | 'growth' | 'enterprise'
  packageName: text('package_name').notNull(),
  priceUsd: integer('price_usd').notNull(),
  businessName: text('business_name').notNull(),
  contactPerson: text('contact_person').notNull(),
  whatsapp: text('whatsapp').notNull(),
  email: text('email').notNull(),
  targetCountry: text('target_country').notNull(),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('New Lead'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
