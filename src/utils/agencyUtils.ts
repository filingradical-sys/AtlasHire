import * as XLSX from 'xlsx';
import { JobListing, RosterCandidate } from '../types';

function neutralizeFormula(value: string): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) return `'${str}`;
  return str;
}

function escapeCsvCell(value: string): string {
  const safe = neutralizeFormula(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function parseYearsExperienceNum(raw: string): number {
  if (!raw) return 0;
  const match = raw.match(/(\d+(?:\.\d+)?)/);
  return match ? Math.min(45, parseFloat(match[1])) : 0;
}

function tokenize(text: string): Set<string> {
  const stopWords = new Set([
    'and',
    'the',
    'for',
    'with',
    'jobs',
    'job',
    'role',
    'in',
    'of',
    'to',
    'at',
    'a',
    'an',
    'or',
    'senior',
    'junior',
    'latest',
    'visa',
    'sponsorship',
    'full',
    'time',
    'staff',
  ]);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !stopWords.has(t))
  );
}

export interface RankedCandidateMatch {
  candidate: RosterCandidate;
  score: number;
  reasons: string[];
}

export function rankCandidatesForJob(
  job: JobListing,
  roster: RosterCandidate[]
): RankedCandidateMatch[] {
  if (!roster.length) return [];

  const jobRoleTokens = tokenize(job.role);
  const jobContextTokens = tokenize(`${job.role} ${job.company} ${job.visaNote}`);
  const jobCountry = (job.country || '').toLowerCase();

  return roster
    .map((candidate) => {
      let score = 20; // baseline for active candidate
      const reasons: string[] = [];

      const candRoleTokens = tokenize(candidate.jobTitle);
      const roleOverlap = [...jobRoleTokens].filter((t) =>
        [...candRoleTokens].some((c) => c === t || c.includes(t) || t.includes(c))
      );
      if (jobRoleTokens.size > 0 && roleOverlap.length > 0) {
        const rolePts = Math.min(42, Math.round((roleOverlap.length / Math.max(1, jobRoleTokens.size)) * 42));
        score += rolePts;
        reasons.push(`Role match: ${roleOverlap.slice(0, 3).join(', ')}`);
      }

      const skillMatches = candidate.skills.filter((s) => {
        const st = tokenize(s);
        return [...st].some((tok) => jobContextTokens.has(tok));
      });
      if (skillMatches.length > 0) {
        const skillPts = Math.min(20, skillMatches.length * 7);
        score += skillPts;
        reasons.push(`Skills: ${skillMatches.slice(0, 3).join(', ')}`);
      }

      const targetMatch = candidate.targetCountries.some(
        (c) =>
          c.toLowerCase() === jobCountry ||
          jobCountry.includes(c.toLowerCase()) ||
          c.toLowerCase().includes(jobCountry)
      );
      if (targetMatch && jobCountry) {
        score += 10;
        reasons.push(`Targets ${job.country}`);
      }

      const requiredExp = parseYearsExperienceNum(job.experience);
      if (candidate.experienceYearsNum > 0) {
        if (requiredExp === 0 || candidate.experienceYearsNum >= requiredExp) {
          score += 8;
          reasons.push(`${candidate.yearsExperience} exp`);
        } else if (candidate.experienceYearsNum >= requiredExp - 1) {
          score += 4;
        }
      }

      if (candidate.status === 'Verified') {
        score += 5;
        reasons.push('Verified & ready');
      } else if (candidate.status === 'New Application') {
        reasons.push('New application');
      }

      return {
        candidate,
        score: Math.max(12, Math.min(99, score)),
        reasons: reasons.length > 0 ? reasons : ['General trade pool candidate'],
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function exportApplicationsTrackerToExcel(jobs: JobListing[]): void {
  const rows = jobs.map((job, idx) => ({
    '#': idx + 1,
    Status: job.applicationStatus || 'Saved',
    'Company / Employer': neutralizeFormula(job.company),
    'Job Role': neutralizeFormula(job.role),
    'Country & City': neutralizeFormula([job.country, job.city].filter(Boolean).join(', ')),
    'Visa Sponsorship': neutralizeFormula(job.visaStatus),
    'Salary / Benefits': neutralizeFormula(job.salaryBenefits),
    'Experience Needed': neutralizeFormula(job.experience),
    'HR Email': neutralizeFormula(job.hrEmail || 'Not listed'),
    'Direct Apply Link': job.applyUrl || 'Not listed',
    'Saved Date': job.savedAt ? new Date(job.savedAt).toLocaleDateString() : '',
    Notes: neutralizeFormula(job.notes || ''),
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 14 },
    { wch: 24 },
    { wch: 26 },
    { wch: 22 },
    { wch: 20 },
    { wch: 24 },
    { wch: 16 },
    { wch: 26 },
    { wch: 36 },
    { wch: 14 },
    { wch: 26 },
  ];
  if (rows.length > 0) {
    ws['!autofilter'] = { ref: `A1:L${rows.length + 1}` };
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'My Applications');
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `atlashire-applications-tracker-${stamp}.xlsx`);
}

export function exportRosterToExcel(candidates: RosterCandidate[]): void {
  const rows = candidates.map((c) => ({
    'Candidate ID': neutralizeFormula(c.candidateCode),
    'Full Name': neutralizeFormula(c.fullName),
    'Primary Trade / Role': neutralizeFormula(c.jobTitle),
    'Years of Experience': neutralizeFormula(c.yearsExperience),
    'Key Skills': neutralizeFormula(c.skills.join(', ')),
    'Target Countries': neutralizeFormula(c.targetCountries.join(', ') || 'Open'),
    Status: c.status,
    Location: neutralizeFormula(c.currentLocation),
    Languages: neutralizeFormula(c.languages.join(', ')),
    Email: neutralizeFormula(c.email || 'Not listed'),
    Phone: neutralizeFormula(c.phone || 'Not listed'),
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 22 },
    { wch: 24 },
    { wch: 16 },
    { wch: 38 },
    { wch: 22 },
    { wch: 16 },
    { wch: 18 },
    { wch: 20 },
    { wch: 26 },
    { wch: 18 },
  ];
  if (rows.length > 0) {
    ws['!autofilter'] = { ref: `A1:K${rows.length + 1}` };
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Candidate Roster');
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `atlashire-candidate-roster-${stamp}.xlsx`);
}

export function exportRosterToCsv(candidates: RosterCandidate[]): void {
  const headers = [
    'Candidate ID',
    'Full Name',
    'Primary Trade / Role',
    'Years of Experience',
    'Key Skills',
    'Target Countries',
    'Status',
    'Location',
    'Languages',
    'Email',
    'Phone',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const c of candidates) {
    lines.push(
      [
        c.candidateCode,
        c.fullName,
        c.jobTitle,
        c.yearsExperience,
        c.skills.join('; '),
        c.targetCountries.join('; ') || 'Open',
        c.status,
        c.currentLocation,
        c.languages.join('; '),
        c.email || 'Not listed',
        c.phone || 'Not listed',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `atlashire-candidate-roster-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
