export type VisaStatus =
  | 'Sponsored'
  | 'Work Permit Available'
  | 'Verify With Employer'
  | 'Not Sponsored';

export type RegionFilter =
  | 'Global'
  | 'Europe'
  | 'Gulf/UAE'
  | 'UK'
  | 'Canada'
  | 'Australia';

export type ApplicationStatus = 'Saved' | 'Applied' | 'Interviewing' | 'Offer';

export type CandidateStatus =
  | 'New Application'
  | 'Verified'
  | 'Submitted to Hotel'
  | 'Interview'
  | 'Visa Processing';

export interface CandidateDocumentMeta {
  id: string;
  docType: 'cv' | 'photo' | 'passport';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface JobListing {
  id: string;
  company: string;
  country: string;
  city: string;
  role: string;
  experience: string;
  visaStatus: VisaStatus;
  visaNote: string;
  salaryBenefits: string;
  hrEmail: string;
  applyUrl: string;
  sourceLabel: string;
  postedDate: string;
  employmentType: string;
  savedAt?: string;
  applicationStatus?: ApplicationStatus;
  notes?: string;
}

export interface GroundingSource {
  url: string;
  title?: string;
}

export interface CVProfile {
  fileName: string;
  uploadedAt: string;
  fullName: string;
  jobTitle: string;
  yearsExperience: string;
  email: string;
  phone: string;
  currentLocation: string;
  skills: string[];
  languages: string[];
  education: string;
  summary: string;
  suggestedRoles: string[];
  targetCountries: string[];
}

export interface AttachedFileMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  attachedFile?: AttachedFileMeta;
  extractedProfile?: CVProfile;
  region?: RegionFilter;
  visaOnly?: boolean;
  jobs?: JobListing[];
  sources?: GroundingSource[];
  coverLetterSubject?: string;
  coverLetterBody?: string;
  searchQueryUsed?: string;
  notice?: string;
  isFallback?: boolean;
  error?: boolean;
}

export interface SearchSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  region: RegionFilter;
  visaOnly: boolean;
  messages: ChatMessage[];
}

export type ActiveView =
  | 'search'
  | 'tailor'
  | 'apply'
  | 'applications'
  | 'my-status'
  | 'approvals'
  | 'roster'
  | 'cv';

export type ResumeTheme = 'navy' | 'teal' | 'charcoal';

export type PhotoShape = 'circle' | 'rounded';

export interface ResumeExperienceItem {
  role: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  bullets: string[];
}

export interface ResumeEducationItem {
  degree: string;
  institution: string;
  location: string;
  year: string;
  details: string;
}

export interface TailoredResume {
  fullName: string;
  jobTitle: string;
  email: string;
  phone: string;
  location: string;
  websiteOrLinkedIn: string;
  summary: string;
  coreSkills: string[];
  experience: ResumeExperienceItem[];
  education: ResumeEducationItem[];
  certifications: string[];
  languages: string[];
  yearsExperience: string;
  suggestedTargetCountries: string[];
  tailorNotes?: string;
}

export interface AtsCheckResult {
  score: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  strengths: string[];
  improvements: string[];
}

export interface StyledCoverLetter {
  recipientLine: string;
  subject: string;
  salutation: string;
  paragraphs: string[];
  signOff: string;
  senderName: string;
  senderTitle: string;
  senderContact: string;
}

export interface VisaChecklistData {
  country: string;
  visaType: string;
  processingTime: string;
  summary: string;
  requiredDocuments: string[];
  stepByStep: string[];
  feesAndTips: string;
  sources: GroundingSource[];
}

export interface InterviewQuestion {
  question: string;
  sampleAnswer: string;
  focusArea: string;
}

export interface InterviewPrepData {
  role: string;
  company: string;
  questions: InterviewQuestion[];
  recruiterTips: string[];
}

export interface AgencyBranding {
  agencyName: string;
  agencyEmail: string;
  agencyPhone: string;
  agencyWebsite: string;
  logoDataUrl: string | null;
  blindCvMode: boolean;
}

export interface RosterCandidate {
  id: string;
  candidateCode: string;
  fileName: string;
  uploadedAt: string;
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
  status: CandidateStatus;
  rawText?: string;
  documents?: CandidateDocumentMeta[];
}

export type PortalApplicationStatus =
  | 'Interested (Pending Admin Approval)'
  | 'Applied'
  | 'Under Review'
  | 'Interview Scheduled'
  | 'Selection Approved'
  | 'Eligible'
  | 'Rejected';

export const PORTAL_APPLICATION_STATUSES: PortalApplicationStatus[] = [
  'Interested (Pending Admin Approval)',
  'Applied',
  'Under Review',
  'Interview Scheduled',
  'Selection Approved',
  'Eligible',
  'Rejected',
];

export interface PortalUserPublic {
  id: string;
  fullName: string;
  email: string;
  phone: string;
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

export interface ClientJobApplication {
  id: string;
  portalUserId: string;
  company: string;
  country: string;
  city: string;
  role: string;
  status: PortalApplicationStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminJobApplication extends ClientJobApplication {
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  clientJobTitle: string;
  clientYearsExperience: string;
  clientSkills: string[];
  clientParsedCvText: string;
  clientCvUrl: string;
  clientCvFileName: string;
  hrEmail: string;
  applyUrl: string;
  salaryBenefits: string;
  visaStatus: string;
  visaNote: string;
  experience: string;
  isManual: boolean;
}

export type PortalPlanId = 'starter' | 'growth' | 'enterprise';

export type PortalInquiryStatus =
  | 'New Lead'
  | 'Demo Scheduled'
  | 'Proposal Sent'
  | 'Closed Won'
  | 'Archived';

export const PORTAL_INQUIRY_STATUSES: PortalInquiryStatus[] = [
  'New Lead',
  'Demo Scheduled',
  'Proposal Sent',
  'Closed Won',
  'Archived',
];

export interface PortalInquiry {
  id: string;
  packageId: PortalPlanId;
  packageName: string;
  priceUsd: number;
  businessName: string;
  contactPerson: string;
  whatsapp: string;
  email: string;
  targetCountry: string;
  notes: string;
  status: PortalInquiryStatus;
  createdAt: string;
  updatedAt: string;
}
