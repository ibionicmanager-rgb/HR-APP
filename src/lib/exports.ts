import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { CompanySettings, Employee, PayrollRow } from '../types/hr';
import {
  amountInWords,
  formatDDMMYYYY,
  formatINR,
  formatINR2,
  formatShiftLabel,
  getCycleForMonth,
  getLocalToday,
  monthLabel,
} from './dates';
import { fillLetterTemplate, getPayslipSummary } from './hrLogic';

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  downloadBlob(filename, new Blob([json], { type: 'application/json' }));
}

export function exportReportExcel(
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
  sheetName: string
): void {
  const wb = XLSX.utils.book_new();
  const wsData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const colWidths = headers.map((h, i) => {
    let maxLen = String(h).length;
    for (const r of rows) {
      const len = String(r[i] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(40, Math.max(10, maxLen + 2)) };
  });
  ws['!cols'] = colWidths;
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportReportPdf(
  title: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
  settings: CompanySettings
): void {
  const landscape = headers.length > 6;
  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  let x = 36;
  if (settings.logoDataUrl && settings.logoWidth && settings.logoHeight) {
    try {
      const lh = 26;
      const lw = Math.min(lh * (settings.logoWidth / settings.logoHeight), 90);
      doc.addImage(settings.logoDataUrl, 'PNG', 36, 16, lw, lh);
      x = 36 + lw + 10;
    } catch {
      // skip invalid logo gracefully
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x, 33);

  autoTable(doc, {
    startY: 52,
    margin: { left: 36, right: 36 },
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: {
      fontSize: headers.length > 9 ? 6.5 : 8.5,
      cellPadding: 3.5,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [29, 78, 216],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    didParseCell(hook) {
      if (hook.section !== 'body') return;
      const t = String(hook.cell.raw ?? '').trim();
      let fill: [number, number, number] | null = null;
      let text: [number, number, number] | null = null;

      if (t.includes('OUT pending')) {
        fill = [255, 237, 213];
        text = [154, 52, 18];
      } else if (t.includes('Pending') && (t.startsWith('Absent') || t.startsWith('Casual') || t.startsWith('Sick'))) {
        fill = [254, 243, 199];
        text = [146, 64, 14];
      } else if (t.includes('Pending') && t.startsWith('Week off')) {
        fill = [204, 251, 241];
        text = [17, 94, 89];
      } else if (t.startsWith('Holiday') || t === 'Public Holiday') {
        fill = [243, 232, 255];
        text = [107, 33, 168];
      } else if (t.startsWith('Perm')) {
        // Fixed: Permission cells now properly shaded cobalt blue in PDF
        fill = [219, 234, 254];
        text = [30, 64, 175];
      } else if (t === 'Absent') {
        fill = [254, 226, 226];
        text = [153, 27, 27];
      } else if (t === 'Week off') {
        fill = [204, 251, 241];
        text = [17, 94, 89];
      } else if (/^\d+:\d{2}/.test(t) || t === 'P' || t.includes('(half)')) {
        fill = [220, 252, 231];
        text = [22, 101, 52];
      }

      if (fill) hook.cell.styles.fillColor = fill;
      if (text) hook.cell.styles.textColor = text;
    },
  });

  doc.save(`${filename}.pdf`);
}

function getLastTableY(doc: jsPDF): number {
  const withTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return withTable.lastAutoTable?.finalY ?? 120;
}

function drawLetterhead(doc: jsPDF, settings: CompanySettings): number {
  const W = doc.internal.pageSize.getWidth();
  let x = 48;
  doc.setFillColor(29, 78, 216);
  doc.rect(0, 0, W, 6, 'F');

  if (settings.logoDataUrl && settings.logoWidth && settings.logoHeight) {
    try {
      const lh = 44;
      const lw = Math.min(lh * (settings.logoWidth / settings.logoHeight), 120);
      doc.addImage(settings.logoDataUrl, 'PNG', 48, 24, lw, lh);
      x = 48 + lw + 14;
    } catch {
      // skip invalid logo
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.companyName || 'Company', x, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  if (settings.address) {
    doc.text(doc.splitTextToSize(settings.address, W - x - 48), x, 60);
  }

  doc.setDrawColor(29, 78, 216);
  doc.setLineWidth(1);
  doc.line(48, 84, W - 48, 84);
  doc.setTextColor(15, 23, 42);
  return 104;
}

function drawFooter(doc: jsPDF, settings: CompanySettings): void {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.line(48, H - 44, W - 48, H - 44);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('This is a computer-generated document.', 48, H - 30);
    doc.text(`${settings.companyName || ''}  |  Page ${i} of ${total}`, W - 48, H - 30, {
      align: 'right',
    });
  }
  doc.setTextColor(15, 23, 42);
}

/**
 * Executive corporate A4 Payslip PDF (Salary & Attendance only — Expenses excluded).
 */
export function buildPayslipPdf(row: PayrollRow, settings: CompanySettings): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 42;
  const CW = W - M * 2;
  const cycle = getCycleForMonth(row.cycleMonth, settings.cycleStartDay);
  const slip = getPayslipSummary(row);

  const INK: [number, number, number] = [15, 23, 42];
  const SLATE: [number, number, number] = [71, 85, 105];
  const MUTED: [number, number, number] = [100, 116, 139];
  const LINE: [number, number, number] = [203, 213, 225];
  const SOFT: [number, number, number] = [248, 250, 252];
  const PAID_GREEN: [number, number, number] = [22, 101, 52];
  const PENDING_AMBER: [number, number, number] = [146, 64, 14];
  const WHITE: [number, number, number] = [255, 255, 255];

  // Top executive bar
  doc.setFillColor(...INK);
  doc.rect(0, 0, W, 6, 'F');

  // Subtle outer frame border for print-ready crispness
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.75);
  doc.rect(24, 20, W - 48, H - 40);

  // Header: Company logo + identity on left, clean title block on right
  let headerX = M;
  if (settings.logoDataUrl && settings.logoWidth && settings.logoHeight) {
    try {
      const lh = 44;
      const lw = Math.min(lh * (settings.logoWidth / settings.logoHeight), 115);
      doc.addImage(settings.logoDataUrl, 'PNG', M, 40, lw, lh);
      headerX = M + lw + 14;
    } catch {
      // skip invalid logo
    }
  } else {
    // Clean monogram mark when no logo image is configured
    doc.setFillColor(...INK);
    doc.roundedRect(M, 42, 38, 38, 4, 4, 'F');
    const initials = (settings.companyName || 'HR')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...WHITE);
    doc.text(initials || 'HR', M + 19, 66, { align: 'center' });
    headerX = M + 50;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...INK);
  doc.text(settings.companyName || 'Company', headerX, 57);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE);
  if (settings.address) {
    const addrLines = doc.splitTextToSize(settings.address, W - headerX - 200) as string[];
    doc.text(addrLines.slice(0, 3), headerX, 71);
  } else {
    doc.text('Payroll & Human Resources Department', headerX, 71);
  }

  // Right title block (clean typographic hierarchy, no garish pill box)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...INK);
  doc.text('Salary Slip', W - M, 55, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...SLATE);
  doc.text(monthLabel(row.cycleMonth), W - M, 70, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(`Cycle: ${cycle.label}`, W - M, 83, { align: 'right' });

  // Strong section divider under header
  doc.setDrawColor(...INK);
  doc.setLineWidth(1.2);
  doc.line(M, 102, W - M, 102);

  // Employee & Pay Details 2-column structured table
  let y = 118;
  const doj = row.employee.joiningDate ? formatDDMMYYYY(row.employee.joiningDate) : '-';
  const payStatusText =
    row.status === 'Paid'
      ? `Paid${row.paidDate ? ` (${formatDDMMYYYY(row.paidDate)})` : ''}`
      : 'Pending';

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    theme: 'grid',
    styles: {
      fontSize: 8.8,
      cellPadding: { top: 6, right: 8, bottom: 6, left: 8 },
      lineColor: LINE,
      lineWidth: 0.5,
      textColor: INK,
      valign: 'middle',
    },
    columnStyles: {
      0: { fillColor: SOFT, fontStyle: 'bold', textColor: SLATE, cellWidth: 98 },
      1: { cellWidth: CW / 2 - 98 },
      2: { fillColor: SOFT, fontStyle: 'bold', textColor: SLATE, cellWidth: 98 },
      3: { cellWidth: CW / 2 - 98 },
    },
    body: [
      ['Employee Name', row.employee.name, 'Employee ID', row.employee.code],
      ['Designation', row.employee.role || '-', 'Department', row.employee.dept || '-'],
      ['Date of Joining', doj, 'Pay Period', cycle.label],
      ['Days in Cycle', `${row.daysInCycle} days`, 'Paid Days', `${row.paidDays} days`],
      [
        'Payment Status',
        payStatusText,
        'Payment Mode',
        row.status === 'Paid' ? row.paymentMode || '-' : '-',
      ],
    ],
    didParseCell(hook) {
      if (hook.row.index === 4 && hook.column.index === 1) {
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.textColor = row.status === 'Paid' ? PAID_GREEN : PENDING_AMBER;
      }
    },
  });

  y = getLastTableY(doc) + 16;

  // Attendance Summary Ledger Strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE);
  doc.text('Attendance Summary', M, y);

  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: { top: 6, right: 6, bottom: 6, left: 6 },
      lineColor: LINE,
      lineWidth: 0.5,
      halign: 'center',
      textColor: INK,
    },
    headStyles: {
      fillColor: SOFT,
      textColor: SLATE,
      fontStyle: 'bold',
      fontSize: 8,
    },
    bodyStyles: {
      fontStyle: 'bold',
      fontSize: 10,
    },
    head: [['Present', 'Permission', 'Half Day', 'Week Off', 'Holidays', 'Absent (LOP)', 'Paid Days']],
    body: [
      [
        String(row.presentDays),
        String(row.permissionDays),
        String(row.halfDays),
        String(row.weekOffDays),
        String(row.holidayDays),
        String(slip.absentDays),
        String(row.paidDays),
      ],
    ],
    didParseCell(hook) {
      if (hook.section === 'body' && hook.column.index === 5 && slip.absentDays > 0) {
        hook.cell.styles.textColor = [153, 27, 27];
      }
      if (hook.section === 'body' && hook.column.index === 6) {
        hook.cell.styles.textColor = PAID_GREEN;
      }
    },
  });

  y = getLastTableY(doc) + 22;

  // Combined Earnings & Deductions aligned 4-column corporate table
  const halfW = CW / 2;
  const amtColW = 92;
  const labelColW = halfW - amtColW;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE);
  doc.text('Salary Breakdown (in INR)', M, y);

  autoTable(doc, {
    startY: y + 6,
    margin: { left: M, right: M },
    theme: 'grid',
    styles: {
      fontSize: 9.5,
      cellPadding: { top: 9, right: 10, bottom: 9, left: 10 },
      lineColor: LINE,
      lineWidth: 0.5,
      textColor: INK,
      valign: 'middle',
    },
    headStyles: {
      fillColor: INK,
      textColor: WHITE,
      fontStyle: 'bold',
      fontSize: 9,
      cellPadding: { top: 8, right: 10, bottom: 8, left: 10 },
    },
    footStyles: {
      fillColor: SOFT,
      textColor: INK,
      fontStyle: 'bold',
      fontSize: 9.5,
      cellPadding: { top: 9, right: 10, bottom: 9, left: 10 },
    },
    columnStyles: {
      0: { cellWidth: labelColW, halign: 'left' },
      1: { cellWidth: amtColW, halign: 'right' },
      2: { cellWidth: labelColW, halign: 'left' },
      3: { cellWidth: amtColW, halign: 'right' },
    },
    head: [['Earnings', 'Amount (INR)', 'Deductions', 'Amount (INR)']],
    body: [
      [
        'Basic Salary',
        formatINR2(slip.basicSalary),
        `Loss of Pay (Absent · ${slip.absentDays} ${slip.absentDays === 1 ? 'day' : 'days'})`,
        formatINR2(slip.absentCut),
      ],
    ],
    foot: [
      [
        'Gross Earnings',
        formatINR2(slip.grossEarnings),
        'Total Deductions',
        formatINR2(slip.totalDeductions),
      ],
    ],
    didParseCell(hook) {
      if (hook.column.index === 1 || hook.column.index === 3) {
        hook.cell.styles.halign = 'right';
      }
      if (hook.section === 'body' && hook.column.index === 3 && slip.absentCut > 0) {
        hook.cell.styles.textColor = [153, 27, 27];
      }
    },
  });

  y = getLastTableY(doc) + 20;

  // Net Payable authoritative dark slate banner
  doc.setFillColor(...INK);
  doc.roundedRect(M, y, CW, 56, 3, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...WHITE);
  doc.text('Net Payable', M + 18, y + 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(203, 213, 225);
  doc.text('Gross Earnings less Loss of Pay', M + 18, y + 42);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...WHITE);
  doc.text(`INR ${formatINR2(slip.netPay)}`, W - M - 18, y + 34, { align: 'right' });

  // Amount in words strip
  y += 56;
  doc.setFillColor(...SOFT);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.5);
  doc.rect(M, y, CW, 30, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE);
  doc.text('Amount in Words:', M + 12, y + 19);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  const words = `${slip.netPay < 0 ? 'Minus ' : ''}Rupees ${amountInWords(slip.netPay)} Only`;
  doc.text(doc.splitTextToSize(words, CW - 108) as string[], M + 96, y + 19);

  y += 52;

  // Payment reference / basis row
  if (row.reference || row.paidDate) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE);
    const parts: string[] = [];
    if (row.paidDate) parts.push(`Disbursed on ${formatDDMMYYYY(row.paidDate)}`);
    if (row.paymentMode) parts.push(`Mode: ${row.paymentMode}`);
    if (row.reference) parts.push(`Reference: ${row.reference}`);
    doc.text(parts.join('   |   '), M, y);
  }

  // Authorized Signatory block near bottom
  const sigY = Math.max(y + 42, H - 140);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.75);
  doc.line(W - M - 170, sigY, W - M, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(settings.signatory || 'Authorized Signatory', W - M, sigY + 14, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(settings.companyName || 'Human Resources', W - M, sigY + 26, { align: 'right' });

  // Quiet corporate footer
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.5);
  doc.line(M, H - 56, W - M, H - 56);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED);
  doc.text(
    `This is a computer-generated salary slip issued by ${settings.companyName || 'the company'}. No physical signature is required.`,
    M,
    H - 41
  );
  doc.text('Confidential  |  Page 1 of 1', W - M, H - 41, { align: 'right' });

  return doc;
}

export function downloadPayslipPdf(row: PayrollRow, settings: CompanySettings): void {
  const doc = buildPayslipPdf(row, settings);
  doc.save(`payslip-${row.employee.code}-${row.cycleMonth}.pdf`);
}

export function buildLetterPdf(
  kind: 'offer' | 'welcome',
  employee: Employee,
  settings: CompanySettings,
  joiningDate?: string
): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const isOffer = kind === 'offer';
  let y = drawLetterhead(doc, settings);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Ref: ${isOffer ? 'OFFER' : 'WELCOME'}/${employee.code}/${getLocalToday().slice(0, 4)}`,
    48,
    y + 10
  );
  doc.text(`Date: ${formatDDMMYYYY(getLocalToday())}`, W - 48, y + 10, { align: 'right' });

  y += 38;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('To,', 48, y);
  doc.text(employee.name, 48, y + 15);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${employee.role || ''}${employee.dept ? `, ${employee.dept}` : ''}`,
    48,
    y + 30
  );

  y += 56;
  const subject = isOffer
    ? `Offer of Employment - ${employee.role || 'Position'}`
    : `Welcome to ${settings.companyName || 'the Team'}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(`Subject: ${subject}`, 48, y);
  const tw = doc.getTextWidth(`Subject: ${subject}`);
  doc.setLineWidth(0.6);
  doc.setDrawColor(15, 23, 42);
  doc.line(48, y + 3, 48 + tw, y + 3);
  y += 24;

  if (isOffer) {
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      margin: { left: 48, right: 48 },
      styles: {
        fontSize: 9.5,
        cellPadding: 5,
        lineColor: [203, 213, 225],
        lineWidth: 0.5,
        textColor: [30, 41, 59],
      },
      columnStyles: {
        0: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 140 },
      },
      body: [
        ['Position', employee.role || '-'],
        ['Department', employee.dept || '-'],
        ['Date of joining', formatDDMMYYYY(joiningDate || employee.joiningDate || getLocalToday())],
        ['Monthly salary', `Rs. ${formatINR(employee.salary || 0)}`],
        ['Working hours', formatShiftLabel(employee.workStart, employee.workEnd)],
      ],
    });
    y = getLastTableY(doc) + 24;
  }

  const rawBody = fillLetterTemplate(
    isOffer ? settings.offerTemplate : settings.welcomeTemplate,
    employee,
    settings,
    joiningDate
  ).replace(/^\s*Date:[^\n]*\n+/, '');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  const lines = doc.splitTextToSize(rawBody, W - 96) as string[];
  for (const line of lines) {
    if (y > H - 90) {
      doc.addPage();
      y = drawLetterhead(doc, settings) + 12;
    }
    doc.text(line, 48, y);
    y += 16;
  }

  if (isOffer) {
    if (y > H - 150) {
      doc.addPage();
      y = drawLetterhead(doc, settings) + 12;
    }
    y += 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Acceptance', 48, y);
    doc.setFont('helvetica', 'normal');
    doc.text('I accept the above offer of employment.', 48, y + 15);
    doc.setDrawColor(148, 163, 184);
    doc.line(48, y + 52, 230, y + 52);
    doc.line(W - 230, y + 52, W - 48, y + 52);
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('Employee signature', 48, y + 66);
    doc.text('Date', W - 230, y + 66);
  }

  drawFooter(doc, settings);
  return doc;
}

export function downloadLetterPdf(
  kind: 'offer' | 'welcome',
  employee: Employee,
  settings: CompanySettings,
  joiningDate?: string
): void {
  const doc = buildLetterPdf(kind, employee, settings, joiningDate);
  doc.save(`${kind}-letter-${employee.code}.pdf`);
}
