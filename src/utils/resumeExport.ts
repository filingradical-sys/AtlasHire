import jsPDF from 'jspdf';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import {
  AgencyBranding,
  PhotoShape,
  ResumeTheme,
  StyledCoverLetter,
  TailoredResume,
  VisaChecklistData,
} from '../types';

export interface ThemePalette {
  id: ResumeTheme;
  name: string;
  primaryHex: string;
  accentHex: string;
  tintHex: string;
  textOnPrimaryHex: string;
  subOnPrimaryHex: string;
  primaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  tintRgb: [number, number, number];
}

export const RESUME_THEMES: Record<ResumeTheme, ThemePalette> = {
  navy: {
    id: 'navy',
    name: 'Classic Navy',
    primaryHex: '#13294B',
    accentHex: '#1D4ED8',
    tintHex: '#EFF4FA',
    textOnPrimaryHex: '#FFFFFF',
    subOnPrimaryHex: '#CBD5E1',
    primaryRgb: [19, 41, 75],
    accentRgb: [29, 78, 216],
    tintRgb: [239, 244, 250],
  },
  teal: {
    id: 'teal',
    name: 'Modern Teal',
    primaryHex: '#0F4C5C',
    accentHex: '#0D9488',
    tintHex: '#ECF6F7',
    textOnPrimaryHex: '#FFFFFF',
    subOnPrimaryHex: '#CFE4E8',
    primaryRgb: [15, 76, 92],
    accentRgb: [13, 148, 136],
    tintRgb: [236, 246, 247],
  },
  charcoal: {
    id: 'charcoal',
    name: 'Minimal Charcoal',
    primaryHex: '#1E293B',
    accentHex: '#475569',
    tintHex: '#F3F4F6',
    textOnPrimaryHex: '#FFFFFF',
    subOnPrimaryHex: '#CBD5E1',
    primaryRgb: [30, 41, 59],
    accentRgb: [71, 85, 105],
    tintRgb: [243, 244, 246],
  },
};

function slugifyName(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  return clean || 'executive-cv';
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function renderMaskedPhotoPng(
  photoDataUrl: string,
  shape: PhotoShape,
  sizePx = 320
): Promise<{ dataUrl: string; bytes: Uint8Array }> {
  const img = await loadImage(photoDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas rendering unavailable.');
  }

  ctx.clearRect(0, 0, sizePx, sizePx);
  ctx.save();
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(sizePx / 2, sizePx / 2, sizePx / 2, 0, Math.PI * 2);
  } else {
    const r = sizePx * 0.14;
    ctx.moveTo(r, 0);
    ctx.lineTo(sizePx - r, 0);
    ctx.quadraticCurveTo(sizePx, 0, sizePx, r);
    ctx.lineTo(sizePx, sizePx - r);
    ctx.quadraticCurveTo(sizePx, sizePx, sizePx - r, sizePx);
    ctx.lineTo(r, sizePx);
    ctx.quadraticCurveTo(0, sizePx, 0, sizePx - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
  }
  ctx.closePath();
  ctx.clip();

  const srcRatio = img.width / img.height;
  let sx = 0;
  let sy = 0;
  let sWidth = img.width;
  let sHeight = img.height;
  if (srcRatio > 1) {
    sWidth = img.height;
    sx = (img.width - sWidth) / 2;
  } else if (srcRatio < 1) {
    sHeight = img.width;
    sy = Math.max(0, (img.height - sHeight) * 0.25);
  }

  ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, sizePx, sizePx);
  ctx.restore();

  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(sizePx / 2, sizePx / 2, sizePx / 2 - 4, 0, Math.PI * 2);
  } else {
    const r = sizePx * 0.13;
    const pad = 4;
    const s = sizePx - pad * 2;
    ctx.moveTo(pad + r, pad);
    ctx.lineTo(pad + s - r, pad);
    ctx.quadraticCurveTo(pad + s, pad, pad + s, pad + r);
    ctx.lineTo(pad + s, pad + s - r);
    ctx.quadraticCurveTo(pad + s, pad + s, pad + s - r, pad + s);
    ctx.lineTo(pad + r, pad + s);
    ctx.quadraticCurveTo(pad, pad + s, pad, pad + s - r);
    ctx.lineTo(pad, pad + r);
    ctx.quadraticCurveTo(pad, pad, pad + r, pad);
  }
  ctx.closePath();
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.stroke();

  const dataUrl = canvas.toDataURL('image/png');
  return { dataUrl, bytes: dataUrlToBytes(dataUrl) };
}

async function normalizeLogoPng(
  logoDataUrl: string,
  maxWidth = 220,
  maxHeight = 72
): Promise<{ dataUrl: string; bytes: Uint8Array; width: number; height: number }> {
  const img = await loadImage(logoDataUrl);
  const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
  const width = Math.max(1, Math.round(img.width * ratio));
  const height = Math.max(1, Math.round(img.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/png');
  return { dataUrl, bytes: dataUrlToBytes(dataUrl), width, height };
}

export function getDisplayContactLine(
  resume: TailoredResume,
  agencyBranding?: AgencyBranding
): string {
  const isBlind = Boolean(agencyBranding?.blindCvMode);
  if (isBlind && agencyBranding) {
    const parts = [
      resume.location,
      agencyBranding.agencyName ? `Represented by ${agencyBranding.agencyName}` : '',
      agencyBranding.agencyEmail,
      agencyBranding.agencyPhone,
      agencyBranding.agencyWebsite,
    ].filter(Boolean);
    return parts.join('   ·   ') || 'Contact representing recruitment agency';
  }
  return [resume.location, resume.phone, resume.email, resume.websiteOrLinkedIn]
    .filter(Boolean)
    .join('   ·   ');
}

export async function exportResumeToPdf(
  resume: TailoredResume,
  themeId: ResumeTheme,
  photoDataUrl: string | null,
  photoShape: PhotoShape,
  agencyBranding?: AgencyBranding
): Promise<void> {
  const theme = RESUME_THEMES[themeId];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 42;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 40;

  let maskedPhoto: { dataUrl: string; bytes: Uint8Array } | null = null;
  if (photoDataUrl) {
    try {
      maskedPhoto = await renderMaskedPhotoPng(photoDataUrl, photoShape, 360);
    } catch {
      maskedPhoto = null;
    }
  }

  let agencyLogo: { dataUrl: string; width: number; height: number } | null = null;
  if (agencyBranding?.logoDataUrl) {
    try {
      agencyLogo = await normalizeLogoPng(agencyBranding.logoDataUrl, 160, 44);
    } catch {
      agencyLogo = null;
    }
  }

  const hasAgencyTopStrip = Boolean(
    agencyBranding && (agencyBranding.agencyName || agencyLogo)
  );
  let y = 0;

  if (hasAgencyTopStrip && agencyBranding) {
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, pageWidth, 40, 'F');
    if (agencyLogo) {
      const scaledH = Math.min(24, agencyLogo.height);
      const scaledW = (agencyLogo.width / agencyLogo.height) * scaledH;
      doc.addImage(agencyLogo.dataUrl, 'PNG', marginX, 8, scaledW, scaledH);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...theme.primaryRgb);
    const leftTextX = agencyLogo ? marginX + Math.min(24, agencyLogo.height) * (agencyLogo.width / agencyLogo.height) + 10 : marginX;
    if (agencyBranding.agencyName) {
      doc.text(agencyBranding.agencyName, leftTextX, 23);
    }
    const rightMeta = [
      agencyBranding.blindCvMode ? 'BLIND AGENCY PROFILE' : '',
      agencyBranding.agencyEmail,
      agencyBranding.agencyPhone,
    ]
      .filter(Boolean)
      .join('  ·  ');
    if (rightMeta) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(rightMeta, pageWidth - marginX, 23, { align: 'right' });
    }
    y = 40;
  }

  // Executive header band
  const headerHeight = maskedPhoto ? 120 : 104;
  doc.setFillColor(...theme.primaryRgb);
  doc.rect(0, y, pageWidth, headerHeight, 'F');

  const textRightLimit = maskedPhoto ? contentWidth - 96 : contentWidth;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  const nameLines = doc.splitTextToSize(resume.fullName || 'Candidate Name', textRightLimit);
  doc.text(nameLines, marginX, y + 40);

  let headerY = y + 40 + (nameLines.length - 1) * 22 + 19;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(226, 232, 240);
  const titleLines = doc.splitTextToSize(resume.jobTitle || '', textRightLimit);
  doc.text(titleLines, marginX, headerY);
  headerY += titleLines.length * 14 + 5;

  const contactText = getDisplayContactLine(resume, agencyBranding);
  if (contactText) {
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    const contactLines = doc.splitTextToSize(contactText, textRightLimit);
    doc.text(contactLines, marginX, Math.min(headerY, y + headerHeight - 14));
  }

  if (maskedPhoto) {
    const imgSize = 74;
    doc.addImage(
      maskedPhoto.dataUrl,
      'PNG',
      pageWidth - marginX - imgSize,
      y + (headerHeight - imgSize) / 2,
      imgSize,
      imgSize
    );
  }

  y += headerHeight + 26;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 44;
    }
  };

  const drawSectionHeading = (label: string) => {
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...theme.primaryRgb);
    doc.text(label.toUpperCase(), marginX, y);
    y += 5;
    doc.setDrawColor(...theme.accentRgb);
    doc.setLineWidth(1.2);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 15;
  };

  if (resume.summary) {
    drawSectionHeading('Executive Summary');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(resume.summary, contentWidth);
    for (const line of lines) {
      ensureSpace(14);
      doc.text(line, marginX, y);
      y += 13.5;
    }
    y += 10;
  }

  if (resume.coreSkills.length > 0) {
    drawSectionHeading('Core Skills');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const colCount = 3;
    const colGap = 14;
    const colWidth = (contentWidth - colGap * (colCount - 1)) / colCount;
    const rows = Math.ceil(resume.coreSkills.length / colCount);
    for (let r = 0; r < rows; r += 1) {
      ensureSpace(16);
      for (let c = 0; c < colCount; c += 1) {
        const skill = resume.coreSkills[r * colCount + c];
        if (!skill) continue;
        const x = marginX + c * (colWidth + colGap);
        doc.setFillColor(...theme.accentRgb);
        doc.circle(x + 2, y - 3, 1.6, 'F');
        doc.setTextColor(30, 41, 59);
        const clipped = doc.splitTextToSize(skill, colWidth - 10)[0] || skill;
        doc.text(clipped, x + 9, y);
      }
      y += 14.5;
    }
    y += 10;
  }

  if (resume.experience.length > 0) {
    drawSectionHeading('Work Experience');
    for (const exp of resume.experience) {
      ensureSpace(46);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(exp.role, marginX, y);

      const dateStr = [exp.startDate, exp.endDate].filter(Boolean).join(' – ');
      if (dateStr) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        doc.text(dateStr, pageWidth - marginX, y, { align: 'right' });
      }
      y += 13;

      const orgLine = [exp.company, exp.location].filter(Boolean).join(' · ');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(...theme.accentRgb);
      doc.text(orgLine, marginX, y);
      y += 13;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(51, 65, 85);
      for (const bullet of exp.bullets) {
        const bulletLines = doc.splitTextToSize(bullet, contentWidth - 14);
        ensureSpace(bulletLines.length * 13 + 3);
        doc.setFillColor(...theme.primaryRgb);
        doc.circle(marginX + 3, y - 3, 1.4, 'F');
        for (const bl of bulletLines) {
          doc.text(bl, marginX + 12, y);
          y += 12.8;
        }
        y += 2;
      }
      y += 9;
    }
  }

  if (resume.education.length > 0) {
    drawSectionHeading('Education');
    for (const edu of resume.education) {
      ensureSpace(34);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(edu.degree, marginX, y);
      if (edu.year) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        doc.text(edu.year, pageWidth - marginX, y, { align: 'right' });
      }
      y += 13;
      const instLine = [edu.institution, edu.location].filter(Boolean).join(' · ');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(71, 85, 105);
      doc.text(instLine, marginX, y);
      y += 12;
      if (edu.details) {
        doc.setFontSize(8.8);
        doc.setTextColor(100, 116, 139);
        const detLines = doc.splitTextToSize(edu.details, contentWidth);
        for (const dl of detLines) {
          ensureSpace(12);
          doc.text(dl, marginX, y);
          y += 12;
        }
      }
      y += 6;
    }
    y += 4;
  }

  if (resume.certifications.length > 0) {
    drawSectionHeading('Certifications');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(51, 65, 85);
    for (const cert of resume.certifications) {
      const certLines = doc.splitTextToSize(cert, contentWidth - 14);
      ensureSpace(certLines.length * 13 + 2);
      doc.setFillColor(...theme.accentRgb);
      doc.circle(marginX + 3, y - 3, 1.4, 'F');
      for (const cl of certLines) {
        doc.text(cl, marginX + 12, y);
        y += 12.8;
      }
      y += 2;
    }
    y += 8;
  }

  if (resume.languages.length > 0) {
    drawSectionHeading('Languages');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(51, 65, 85);
    const langLines = doc.splitTextToSize(resume.languages.join('   ·   '), contentWidth);
    for (const ll of langLines) {
      ensureSpace(14);
      doc.text(ll, marginX, y);
      y += 13;
    }
  }

  const totalPages = doc.getNumberOfPages();
  if (totalPages > 1) {
    for (let i = 1; i <= totalPages; i += 1) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      const footLeft =
        agencyBranding?.blindCvMode && agencyBranding?.agencyName
          ? `Prepared by ${agencyBranding.agencyName}`
          : `${resume.fullName} — Curriculum Vitae`;
      doc.text(footLeft, marginX, pageHeight - 18);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 18, {
        align: 'right',
      });
    }
  }

  doc.save(`${slugifyName(resume.fullName)}-cv.pdf`);
}

function noBorders() {
  return {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
}

function makeDocxSectionHeading(label: string, primaryHex: string, accentHex: string): Paragraph {
  return new Paragraph({
    spacing: { before: 220, after: 100 },
    border: {
      bottom: {
        color: accentHex.replace('#', ''),
        space: 3,
        style: BorderStyle.SINGLE,
        size: 10,
      },
    },
    children: [
      new TextRun({
        text: label.toUpperCase(),
        bold: true,
        size: 20,
        color: primaryHex.replace('#', ''),
        font: 'Calibri',
      }),
    ],
  });
}

export async function exportResumeToDocx(
  resume: TailoredResume,
  themeId: ResumeTheme,
  photoDataUrl: string | null,
  photoShape: PhotoShape,
  agencyBranding?: AgencyBranding
): Promise<void> {
  const theme = RESUME_THEMES[themeId];
  const primaryColor = theme.primaryHex.replace('#', '');
  const accentColor = theme.accentHex.replace('#', '');

  let photoBytes: Uint8Array | null = null;
  if (photoDataUrl) {
    try {
      const rendered = await renderMaskedPhotoPng(photoDataUrl, photoShape, 320);
      photoBytes = rendered.bytes;
    } catch {
      photoBytes = null;
    }
  }

  let agencyLogo: { bytes: Uint8Array; width: number; height: number } | null = null;
  if (agencyBranding?.logoDataUrl) {
    try {
      agencyLogo = await normalizeLogoPng(agencyBranding.logoDataUrl, 120, 34);
    } catch {
      agencyLogo = null;
    }
  }

  const children: Array<Paragraph | Table> = [];

  if (agencyBranding && (agencyBranding.agencyName || agencyLogo)) {
    const rightInfo = [
      agencyBranding.blindCvMode ? 'BLIND AGENCY PROFILE' : '',
      agencyBranding.agencyEmail,
      agencyBranding.agencyPhone,
    ]
      .filter(Boolean)
      .join('  ·  ');

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders(),
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' },
                margins: { top: 80, bottom: 80, left: 140, right: 80 },
                verticalAlign: VerticalAlign.CENTER,
                borders: noBorders(),
                children: [
                  new Paragraph({
                    children: [
                      ...(agencyLogo
                        ? [
                            new ImageRun({
                              data: agencyLogo.bytes,
                              transformation: {
                                width: Math.min(80, agencyLogo.width),
                                height: Math.min(
                                  24,
                                  Math.round(
                                    (agencyLogo.height / agencyLogo.width) *
                                      Math.min(80, agencyLogo.width)
                                  )
                                ),
                              },
                              type: 'png',
                            }),
                            new TextRun({ text: '   ' }),
                          ]
                        : []),
                      new TextRun({
                        text: agencyBranding.agencyName || '',
                        bold: true,
                        size: 18,
                        color: primaryColor,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' },
                margins: { top: 80, bottom: 80, left: 80, right: 140 },
                verticalAlign: VerticalAlign.CENTER,
                borders: noBorders(),
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: rightInfo,
                        size: 15,
                        color: '475569',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  const contactLine = getDisplayContactLine(resume, agencyBranding);

  const headerCells: TableCell[] = [
    new TableCell({
      width: { size: photoBytes ? 78 : 100, type: WidthType.PERCENTAGE },
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: primaryColor },
      margins: { top: 240, bottom: 240, left: 280, right: 200 },
      verticalAlign: VerticalAlign.CENTER,
      borders: noBorders(),
      children: [
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: resume.fullName || 'Candidate Name',
              bold: true,
              size: 40,
              color: 'FFFFFF',
              font: 'Calibri',
            }),
          ],
        }),
        new Paragraph({
          spacing: { after: contactLine ? 80 : 0 },
          children: [
            new TextRun({
              text: resume.jobTitle || '',
              size: 24,
              color: 'E2E8F0',
              font: 'Calibri',
            }),
          ],
        }),
        ...(contactLine
          ? [
              new Paragraph({
                children: [
                  new TextRun({
                    text: contactLine,
                    size: 17,
                    color: 'CBD5E1',
                    font: 'Calibri',
                  }),
                ],
              }),
            ]
          : []),
      ],
    }),
  ];

  if (photoBytes) {
    headerCells.push(
      new TableCell({
        width: { size: 22, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: primaryColor },
        margins: { top: 200, bottom: 200, left: 120, right: 240 },
        verticalAlign: VerticalAlign.CENTER,
        borders: noBorders(),
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              new ImageRun({
                data: photoBytes,
                transformation: { width: 92, height: 92 },
                type: 'png',
              }),
            ],
          }),
        ],
      })
    );
  }

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: noBorders(),
      rows: [new TableRow({ children: headerCells })],
    })
  );

  if (resume.summary) {
    children.push(makeDocxSectionHeading('Executive Summary', theme.primaryHex, theme.accentHex));
    children.push(
      new Paragraph({
        spacing: { after: 80, line: 276 },
        children: [
          new TextRun({
            text: resume.summary,
            size: 20,
            color: '334155',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  if (resume.coreSkills.length > 0) {
    children.push(makeDocxSectionHeading('Core Skills', theme.primaryHex, theme.accentHex));
    const skillRows: TableRow[] = [];
    for (let i = 0; i < resume.coreSkills.length; i += 3) {
      const cells = [0, 1, 2].map((offset) => {
        const skill = resume.coreSkills[i + offset] || '';
        return new TableCell({
          width: { size: 33.33, type: WidthType.PERCENTAGE },
          borders: noBorders(),
          margins: { top: 30, bottom: 30, left: 40, right: 80 },
          children: [
            new Paragraph({
              children: skill
                ? [
                    new TextRun({
                      text: '•  ',
                      bold: true,
                      color: accentColor,
                      size: 19,
                      font: 'Calibri',
                    }),
                    new TextRun({
                      text: skill,
                      color: '1E293B',
                      size: 19,
                      font: 'Calibri',
                    }),
                  ]
                : [],
            }),
          ],
        });
      });
      skillRows.push(new TableRow({ children: cells }));
    }
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders(),
        rows: skillRows,
      })
    );
  }

  if (resume.experience.length > 0) {
    children.push(makeDocxSectionHeading('Work Experience', theme.primaryHex, theme.accentHex));
    for (const exp of resume.experience) {
      const dateStr = [exp.startDate, exp.endDate].filter(Boolean).join(' – ');
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noBorders(),
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 72, type: WidthType.PERCENTAGE },
                  borders: noBorders(),
                  margins: { top: 100, bottom: 10, left: 0, right: 80 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: exp.role,
                          bold: true,
                          size: 22,
                          color: '0F172A',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 28, type: WidthType.PERCENTAGE },
                  borders: noBorders(),
                  margins: { top: 100, bottom: 10, left: 0, right: 0 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        new TextRun({
                          text: dateStr,
                          size: 18,
                          color: '64748B',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );

      children.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: [exp.company, exp.location].filter(Boolean).join('  ·  '),
              bold: true,
              size: 19,
              color: accentColor,
              font: 'Calibri',
            }),
          ],
        })
      );

      for (const bullet of exp.bullets) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 45, line: 260 },
            children: [
              new TextRun({
                text: bullet,
                size: 19,
                color: '334155',
                font: 'Calibri',
              }),
            ],
          })
        );
      }
    }
  }

  if (resume.education.length > 0) {
    children.push(makeDocxSectionHeading('Education', theme.primaryHex, theme.accentHex));
    for (const edu of resume.education) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noBorders(),
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 78, type: WidthType.PERCENTAGE },
                  borders: noBorders(),
                  margins: { top: 80, bottom: 10, left: 0, right: 80 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: edu.degree,
                          bold: true,
                          size: 20,
                          color: '0F172A',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 22, type: WidthType.PERCENTAGE },
                  borders: noBorders(),
                  margins: { top: 80, bottom: 10, left: 0, right: 0 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        new TextRun({
                          text: edu.year || '',
                          size: 18,
                          color: '64748B',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
      children.push(
        new Paragraph({
          spacing: { after: edu.details ? 30 : 70 },
          children: [
            new TextRun({
              text: [edu.institution, edu.location].filter(Boolean).join('  ·  '),
              size: 19,
              color: '475569',
              font: 'Calibri',
            }),
          ],
        })
      );
      if (edu.details) {
        children.push(
          new Paragraph({
            spacing: { after: 70 },
            children: [
              new TextRun({
                text: edu.details,
                size: 18,
                color: '64748B',
                font: 'Calibri',
              }),
            ],
          })
        );
      }
    }
  }

  if (resume.certifications.length > 0) {
    children.push(makeDocxSectionHeading('Certifications', theme.primaryHex, theme.accentHex));
    for (const cert of resume.certifications) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: cert,
              size: 19,
              color: '334155',
              font: 'Calibri',
            }),
          ],
        })
      );
    }
  }

  if (resume.languages.length > 0) {
    children.push(makeDocxSectionHeading('Languages', theme.primaryHex, theme.accentHex));
    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: resume.languages.join('  ·  '),
            size: 19,
            color: '334155',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 520, bottom: 600, left: 660, right: 660 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugifyName(resume.fullName)}-cv.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Styled Cover Letter PDF
export async function exportCoverLetterToPdf(
  letter: StyledCoverLetter,
  themeId: ResumeTheme
): Promise<void> {
  const theme = RESUME_THEMES[themeId];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 54;
  const contentWidth = pageWidth - marginX * 2;

  doc.setFillColor(...theme.primaryRgb);
  doc.rect(0, 0, pageWidth, 102, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text(letter.senderName, marginX, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(226, 232, 240);
  if (letter.senderTitle) {
    doc.text(letter.senderTitle, marginX, 62);
  }
  if (letter.senderContact) {
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(doc.splitTextToSize(letter.senderContact, contentWidth), marginX, 82);
  }

  let y = 140;
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
    marginX,
    y
  );
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`To: ${letter.recipientLine}`, marginX, y);
  y += 16;

  doc.setTextColor(...theme.accentRgb);
  doc.text(`Subject: ${letter.subject}`, marginX, y);
  y += 24;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.2);
  doc.setTextColor(30, 41, 59);
  doc.text(letter.salutation, marginX, y);
  y += 22;

  for (const para of letter.paragraphs) {
    const lines = doc.splitTextToSize(para, contentWidth);
    doc.text(lines, marginX, y);
    y += lines.length * 15 + 12;
  }

  y += 8;
  doc.text(letter.signOff, marginX, y);
  y += 20;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...theme.primaryRgb);
  doc.text(letter.senderName, marginX, y);

  doc.save(`${slugifyName(letter.senderName)}-cover-letter.pdf`);
}

// Styled Cover Letter Word (.docx)
export async function exportCoverLetterToDocx(
  letter: StyledCoverLetter,
  themeId: ResumeTheme
): Promise<void> {
  const theme = RESUME_THEMES[themeId];
  const primaryColor = theme.primaryHex.replace('#', '');
  const accentColor = theme.accentHex.replace('#', '');

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 680, bottom: 720, left: 820, right: 820 },
          },
        },
        children: [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: noBorders(),
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    shading: { type: ShadingType.CLEAR, color: 'auto', fill: primaryColor },
                    margins: { top: 240, bottom: 240, left: 260, right: 260 },
                    borders: noBorders(),
                    children: [
                      new Paragraph({
                        spacing: { after: 60 },
                        children: [
                          new TextRun({
                            text: letter.senderName,
                            bold: true,
                            size: 36,
                            color: 'FFFFFF',
                            font: 'Calibri',
                          }),
                        ],
                      }),
                      ...(letter.senderTitle
                        ? [
                            new Paragraph({
                              spacing: { after: 60 },
                              children: [
                                new TextRun({
                                  text: letter.senderTitle,
                                  size: 22,
                                  color: 'E2E8F0',
                                  font: 'Calibri',
                                }),
                              ],
                            }),
                          ]
                        : []),
                      ...(letter.senderContact
                        ? [
                            new Paragraph({
                              children: [
                                new TextRun({
                                  text: letter.senderContact,
                                  size: 17,
                                  color: 'CBD5E1',
                                  font: 'Calibri',
                                }),
                              ],
                            }),
                          ]
                        : []),
                    ],
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 360, after: 180 },
            children: [
              new TextRun({
                text: new Date().toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                }),
                size: 19,
                color: '64748B',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: `To: ${letter.recipientLine}`,
                bold: true,
                size: 20,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 220 },
            children: [
              new TextRun({
                text: `Subject: ${letter.subject}`,
                bold: true,
                size: 20,
                color: accentColor,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: letter.salutation,
                size: 21,
                color: '1E293B',
                font: 'Calibri',
              }),
            ],
          }),
          ...letter.paragraphs.map(
            (para) =>
              new Paragraph({
                spacing: { after: 180, line: 290 },
                children: [
                  new TextRun({
                    text: para,
                    size: 21,
                    color: '334155',
                    font: 'Calibri',
                  }),
                ],
              })
          ),
          new Paragraph({
            spacing: { before: 160, after: 140 },
            children: [
              new TextRun({
                text: letter.signOff,
                size: 21,
                color: '1E293B',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: letter.senderName,
                bold: true,
                size: 22,
                color: primaryColor,
                font: 'Calibri',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugifyName(letter.senderName)}-cover-letter.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Country Visa & Document Checklist PDF Export
export function exportVisaChecklistToPdf(data: VisaChecklistData): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 46;
  const contentWidth = pageWidth - marginX * 2;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(`Work Visa & Document Checklist`, marginX, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(203, 213, 225);
  doc.text(data.country, marginX, 58);

  let y = 114;
  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Visa Type: ${data.visaType}`, marginX, y);
  y += 16;
  doc.text(`Processing Time: ${data.processingTime}`, marginX, y);
  y += 22;

  if (data.summary) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.8);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(data.summary, contentWidth);
    doc.text(lines, marginX, y);
    y += lines.length * 14 + 16;
  }

  const drawListSection = (title: string, items: string[], numbered = false) => {
    if (!items.length) return;
    ensureSpace(34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(29, 78, 216);
    doc.text(title.toUpperCase(), marginX, y);
    y += 5;
    doc.setDrawColor(203, 213, 225);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    items.forEach((item, idx) => {
      const prefix = numbered ? `${idx + 1}. ` : '☐  ';
      const lines = doc.splitTextToSize(`${prefix}${item}`, contentWidth);
      ensureSpace(lines.length * 14 + 4);
      doc.text(lines, marginX, y);
      y += lines.length * 14 + 4;
    });
    y += 12;
  };

  drawListSection('Required Documents', data.requiredDocuments, false);
  drawListSection('Step-by-Step Application Process', data.stepByStep, true);

  if (data.feesAndTips) {
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(29, 78, 216);
    doc.text('FEES, ATTESTATION & IMPORTANT TIPS', marginX, y);
    y += 5;
    doc.setDrawColor(203, 213, 225);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(data.feesAndTips, contentWidth);
    doc.text(lines, marginX, y);
  }

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Always verify current immigration rules and fees on the official embassy or ministry portal.',
    marginX,
    pageHeight - 20
  );

  doc.save(`atlashire-visa-checklist-${slugifyName(data.country)}.pdf`);
}
