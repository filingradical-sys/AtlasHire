import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CVProfile, JobListing } from '../types';

export function safeExternalUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function isValidEmail(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(trimmed);
}

export function extractUniqueEmails(jobs: JobListing[]): string[] {
  const seen = new Set<string>();
  const emails: string[] = [];
  for (const job of jobs) {
    const email = (job.hrEmail || '').trim().toLowerCase();
    if (email && isValidEmail(email) && !seen.has(email)) {
      seen.add(email);
      emails.push(email);
    }
  }
  return emails;
}

export function buildMailtoUrl(params: {
  toEmail?: string;
  bccEmails: string[];
  subject: string;
  body: string;
}): string {
  const { toEmail, bccEmails, subject, body } = params;
  const cleanTo = toEmail && isValidEmail(toEmail) ? encodeURIComponent(toEmail.trim()) : '';
  const cleanBcc = bccEmails.filter(isValidEmail).join(',');
  const queryParts: string[] = [];
  if (cleanBcc) queryParts.push(`bcc=${encodeURIComponent(cleanBcc)}`);
  if (subject) queryParts.push(`subject=${encodeURIComponent(subject)}`);
  if (body) queryParts.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${cleanTo}?${queryParts.join('&')}`;
}

function slugifyFileName(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `atlashire-${cleaned || 'jobs'}-${dateStamp}`;
}

function neutralizeFormula(value: string): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(value: string): string {
  const safe = neutralizeFormula(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatLocation(job: JobListing): string {
  return [job.country, job.city].filter(Boolean).join(', ') || 'International';
}

export function exportJobsToExcel(jobs: JobListing[], title: string): void {
  const rows = jobs.map((job, idx) => ({
    '#': idx + 1,
    'Company / Employer': neutralizeFormula(job.company),
    'Country & City': neutralizeFormula(formatLocation(job)),
    'Job Role': neutralizeFormula(job.role),
    'Experience Needed': neutralizeFormula(job.experience),
    'Visa Sponsorship Status': neutralizeFormula(job.visaStatus),
    'Visa / Relocation Notes': neutralizeFormula(job.visaNote || ''),
    'Salary / Benefits': neutralizeFormula(job.salaryBenefits),
    'HR Email': neutralizeFormula(job.hrEmail || 'Not listed'),
    'Direct Apply Link': safeExternalUrl(job.applyUrl) || 'Not listed',
    'Employment Type': neutralizeFormula(job.employmentType || 'Full-time'),
    'Posted / Status': neutralizeFormula(job.postedDate || 'Recent'),
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);

  // Set clean column widths
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 26 },
    { wch: 22 },
    { wch: 28 },
    { wch: 16 },
    { wch: 22 },
    { wch: 30 },
    { wch: 26 },
    { wch: 28 },
    { wch: 38 },
    { wch: 14 },
    { wch: 14 },
  ];

  // Enable auto-filter on header row
  if (rows.length > 0) {
    worksheet['!autofilter'] = { ref: `A1:L${rows.length + 1}` };
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Job Openings');

  // Add a compact summary sheet
  const sponsoredCount = jobs.filter((j) => j.visaStatus === 'Sponsored').length;
  const permitCount = jobs.filter((j) => j.visaStatus === 'Work Permit Available').length;
  const emailCount = extractUniqueEmails(jobs).length;
  const summaryRows = [
    { Metric: 'Search Title', Value: title },
    { Metric: 'Exported Date', Value: new Date().toLocaleDateString() },
    { Metric: 'Total Jobs Exported', Value: jobs.length },
    { Metric: 'Visa Sponsored', Value: sponsoredCount },
    { Metric: 'Work Permit Available', Value: permitCount },
    { Metric: 'Unique HR Emails Found', Value: emailCount },
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 26 }, { wch: 46 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');

  XLSX.writeFile(workbook, `${slugifyFileName(title)}.xlsx`);
}

export function exportJobsToCsv(jobs: JobListing[], title: string): void {
  const headers = [
    'Company / Employer',
    'Country & City',
    'Job Role',
    'Experience Needed',
    'Visa Sponsorship Status',
    'Visa / Relocation Notes',
    'Salary / Benefits',
    'HR Email',
    'Direct Apply Link',
    'Employment Type',
    'Posted',
  ];

  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const job of jobs) {
    lines.push(
      [
        job.company,
        formatLocation(job),
        job.role,
        job.experience,
        job.visaStatus,
        job.visaNote || '',
        job.salaryBenefits,
        job.hrEmail || 'Not listed',
        safeExternalUrl(job.applyUrl) || 'Not listed',
        job.employmentType || 'Full-time',
        job.postedDate || 'Recent',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  // UTF-8 BOM ensures seamless import into Google Sheets and Excel
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugifyFileName(title)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportJobsToPdf(
  jobs: JobListing[],
  title: string,
  options?: { region?: string; visaOnly?: boolean; cvProfile?: CVProfile | null }
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;

  // Clean editorial header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 68, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text('AtlasHire', marginX, 31);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text('Global Live Job Search Report', marginX, 49);

  const exportDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  doc.text(`Generated ${exportDate}`, pageWidth - marginX, 31, { align: 'right' });

  const sponsoredCount = jobs.filter(
    (j) => j.visaStatus === 'Sponsored' || j.visaStatus === 'Work Permit Available'
  ).length;
  const uniqueEmails = extractUniqueEmails(jobs);
  doc.text(
    `${jobs.length} roles  |  ${sponsoredCount} visa/permit friendly  |  ${uniqueEmails.length} HR emails`,
    pageWidth - marginX,
    49,
    { align: 'right' }
  );

  let cursorY = 92;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title.slice(0, 110), marginX, cursorY);
  cursorY += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const filterMeta = [
    options?.region ? `Region: ${options.region}` : 'Region: Global',
    options?.visaOnly ? 'Filter: Visa Sponsorship Only' : 'Filter: All Visa Statuses',
    options?.cvProfile
      ? `Candidate: ${options.cvProfile.fullName} (${options.cvProfile.jobTitle})`
      : '',
  ]
    .filter(Boolean)
    .join('   ·   ');
  doc.text(filterMeta, marginX, cursorY);
  cursorY += 16;

  const tableBody = jobs.map((job) => [
    job.company,
    formatLocation(job),
    job.role,
    job.experience,
    job.visaNote ? `${job.visaStatus}\n${job.visaNote}` : job.visaStatus,
    job.salaryBenefits,
    job.hrEmail || 'Not listed',
    safeExternalUrl(job.applyUrl) ? 'Open listing' : 'Not listed',
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: 40 },
    head: [[
      'Company / Employer',
      'Country & City',
      'Job Role',
      'Experience',
      'Visa Status',
      'Salary / Benefits',
      'HR Email',
      'Apply Link',
    ]],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.5,
      lineColor: [203, 213, 225],
      lineWidth: 0.6,
    },
    alternateRowStyles: {
      fillColor: [250, 251, 252],
    },
    columnStyles: {
      0: { cellWidth: 96, fontStyle: 'bold' },
      1: { cellWidth: 82 },
      2: { cellWidth: 102 },
      3: { cellWidth: 62 },
      4: { cellWidth: 112 },
      5: { cellWidth: 112 },
      6: { cellWidth: 118 },
      7: { cellWidth: 64 },
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 7) {
        const job = jobs[data.row.index];
        const safeUrl = safeExternalUrl(job?.applyUrl);
        if (safeUrl) {
          doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url: safeUrl });
        }
      }
    },
    didDrawPage: (data) => {
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `AtlasHire Job Report — Verify sponsorship & terms directly with the employer.`,
        marginX,
        pageHeight - 18
      );
      doc.text(
        `Page ${data.pageNumber}`,
        pageWidth - marginX,
        pageHeight - 18,
        { align: 'right' }
      );
    },
  });

  if (uniqueEmails.length > 0) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY;
    if (finalY + 56 < pageHeight - 36) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text('Collected HR Emails (comma-separated):', marginX, finalY + 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      const emailLines = doc.splitTextToSize(uniqueEmails.join(', '), pageWidth - marginX * 2);
      doc.text(emailLines, marginX, finalY + 35);
    }
  }

  doc.save(`${slugifyFileName(title)}.pdf`);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildDefaultCoverLetter(
  title: string,
  cvProfile?: CVProfile | null
): { subject: string; body: string } {
  const role = cvProfile?.jobTitle || title || 'Open Position';
  const name = cvProfile?.fullName || '[Your Full Name]';
  const exp = cvProfile?.yearsExperience && cvProfile.yearsExperience !== 'Not specified'
    ? cvProfile.yearsExperience
    : '';
  const skills = cvProfile?.skills?.slice(0, 6).join(', ') || '';

  const contactLines = [
    name,
    cvProfile?.currentLocation || '',
    cvProfile?.email || '[Your Email]',
    cvProfile?.phone || '[Your Phone]',
  ].filter(Boolean);

  return {
    subject: `Application: ${role} — ${name !== '[Your Full Name]' ? name : 'Candidate'}`,
    body: [
      'Dear Hiring Team,',
      '',
      `I am writing to apply for your open ${role} vacancy.`,
      exp
        ? `With ${exp} of experience${skills ? ` and hands-on strengths in ${skills}` : ''}, I am ready to contribute effectively to your operations.`
        : `I bring relevant, dependable experience${skills ? ` in ${skills}` : ''} and would be glad to bring those strengths to your team.`,
      '',
      'Please find my CV ready to share upon request. I am available for an interview at your convenience and happy to discuss start dates, relocation, and work permit requirements.',
      '',
      'Thank you for your consideration.',
      '',
      'Kind regards,',
      ...contactLines,
    ].join('\n'),
  };
}
