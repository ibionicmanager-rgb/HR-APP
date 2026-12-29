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
import { fillLetterTemplate } from './hrLogic';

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
 * Fully itemized Payslip PDF matching Payroll calculations 100%
 * (includes Basic Salary, Bonus, Allowance, Absent Cut, Salary Advance, Staff Purchases, Other Deductions).
 */
export function buildPayslipPdf(row: PayrollRow, settings: CompanySettings): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const cycle = getCycleForMonth(row.cycleMonth, settings.cycleStartDay);

  const PRIMARY: [number, number, number] = [15, 23, 42];
  const ACCENT: [number, number, number] = [29, 78, 216];
  const SOFT_BG: [number, number, number] = [241, 245, 249];

  let x = 40;
  if (settings.logoDataUrl && settings.logoWidth && settings.logoHeight) {
    try {
      const lh = 46;
      const lw = Math.min(lh * (settings.logoWidth / settings.logoHeight), 120);
      doc.addImage(settings.logoDataUrl, 'PNG', 40, 28, lw, lh);
      x = 40 + lw + 14;
    } catch {
      // skip invalid logo
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...PRIMARY);
  doc.text(settings.companyName || 'Company', x, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  if (settings.address) {
    doc.text(doc.splitTextToSize(settings.address, W - x - 240), x, 63);
  }

  doc.setFillColor(...ACCENT);
  doc.roundedRect(W - 228, 26, 188, 54, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text('PAY SLIP', W - 134, 50, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(monthLabel(row.cycleMonth), W - 134, 67, { align: 'center' });

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(1);
  doc.line(40, 96, W - 40, 96);

  let y = 120;
  const kv = (label: string, value: string, cx: number, cy: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(label, cx, cy);
    doc.text(':', cx + 90, cy);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(value, cx + 100, cy);
  };

  kv('Employee Name', row.employee.name, 40, y);
  kv('Employee ID', row.employee.code, 40, y + 18);
  kv('Role', row.employee.role || '-', 40, y + 36);
  kv('Department', row.employee.dept || '-', 40, y + 54);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.8);
  doc.line(W / 2, y - 10, W / 2, y + 62);

  kv('Pay Period', cycle.label, W / 2 + 16, y);
  kv('Days in Cycle', String(row.daysInCycle), W / 2 + 16, y + 18);
  kv('Paid Days', String(row.paidDays), W / 2 + 16, y + 36);
  kv(
    'Payment Status',
    row.status === 'Paid'
      ? `Paid${row.paidDate ? ` (${formatDDMMYYYY(row.paidDate)})` : ''}`
      : 'Pending',
    W / 2 + 16,
    y + 54
  );

  y += 78;
  const bw = (W - 80 - 30) / 4;
  const summaryBoxes: Array<[string, string]> = [
    ['Present / Perm', String(row.presentDays + row.permissionDays)],
    ['Week Off / Holiday', `${row.weekOffDays} / ${row.holidayDays}`],
    ['Absent (incl. Half)', String(row.absentDays)],
    ['Paid Days', String(row.paidDays)],
  ];
  summaryBoxes.forEach(([label, val], i) => {
    const bx = 40 + i * (bw + 10);
    doc.setFillColor(...SOFT_BG);
    doc.roundedRect(bx, y, bw, 44, 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...PRIMARY);
    doc.text(val, bx + bw / 2, y + 20, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(label, bx + bw / 2, y + 34, { align: 'center' });
  });

  y += 62;
  const gw = (W - 80 - 16) / 2;
  const earnRows: string[][] = [['Basic Salary', formatINR2(row.basicSalary)]];
  if (row.bonus > 0) earnRows.push(['Bonus', formatINR2(row.bonus)]);
  if (row.allowance > 0) earnRows.push(['Allowance', formatINR2(row.allowance)]);

  const deductRows: string[][] = [
    [`Absent (${row.absentDays} ${row.absentDays === 1 ? 'day' : 'days'})`, formatINR2(row.absentCut)],
  ];
  if (row.advance > 0) deductRows.push(['Salary Advance', formatINR2(row.advance)]);
  if (row.purchase > 0) deductRows.push(['Staff Purchases', formatINR2(row.purchase)]);
  if (row.otherDeduction > 0) deductRows.push(['Other Deductions', formatINR2(row.otherDeduction)]);

  const baseOpts = {
    theme: 'grid' as const,
    styles: {
      fontSize: 9.5,
      cellPadding: 6,
      lineColor: [203, 213, 225] as [number, number, number],
      lineWidth: 0.5,
      textColor: [30, 41, 59] as [number, number, number],
    },
    headStyles: {
      fillColor: PRIMARY,
      textColor: [255, 255, 255] as [number, number, number],
      fontStyle: 'bold' as const,
    },
    footStyles: {
      fillColor: SOFT_BG,
      textColor: PRIMARY,
      fontStyle: 'bold' as const,
    },
    columnStyles: { 1: { halign: 'right' as const, cellWidth: 88 } },
    didParseCell(hook: { column: { index: number }; cell: { styles: { halign: string } } }) {
      if (hook.column.index === 1) hook.cell.styles.halign = 'right';
    },
  };

  autoTable(doc, {
    ...baseOpts,
    startY: y,
    margin: { left: 40, right: 40 + gw + 16 },
    tableWidth: gw,
    head: [['Earnings', 'Amount (INR)']],
    body: earnRows,
    foot: [['Total Earnings', formatINR2(row.totalEarnings)]],
  });
  const y1 = getLastTableY(doc);

  autoTable(doc, {
    ...baseOpts,
    startY: y,
    margin: { left: 40 + gw + 16, right: 40 },
    tableWidth: gw,
    head: [['Deductions', 'Amount (INR)']],
    body: deductRows,
    foot: [['Total Deductions', formatINR2(row.totalDeductions)]],
  });
  y = Math.max(y1, getLastTableY(doc)) + 20;

  doc.setFillColor(...ACCENT);
  doc.roundedRect(40, y, W - 80, 48, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Net Payable', 56, y + 30);
  doc.text(`INR ${formatINR2(row.netPay)}`, W - 56, y + 30, { align: 'right' });

  y += 66;
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.text(
    `Amount in words: ${row.netPay < 0 ? 'Minus ' : ''}Rupees ${amountInWords(row.netPay)} only`,
    40,
    y
  );

  if (row.expenses.length > 0 && y < H - 170) {
    y += 20;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...PRIMARY);
    doc.text('Itemized Adjustments in This Cycle', 40, y);
    autoTable(doc, {
      startY: y + 8,
      margin: { left: 40, right: 40 },
      theme: 'striped',
      styles: { fontSize: 8.5, cellPadding: 4.5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [71, 85, 105], textColor: [255, 255, 255] },
      head: [['Date', 'Type', 'Details', 'Amount (INR)']],
      body: row.expenses.map((ex) => [
        formatDDMMYYYY(ex.date),
        ex.type,
        ex.note || '-',
        formatINR2(ex.amount),
      ]),
      columnStyles: { 3: { halign: 'right' } },
    });
    y = getLastTableY(doc) + 12;
  }

  if (row.paymentMode || row.reference) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Payment Details: ${row.paymentMode || '-'}${row.reference ? `  |  Ref: ${row.reference}` : ''}`,
      40,
      Math.min(H - 60, y + 16)
    );
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'This is a computer-generated payslip and does not require a physical signature.',
    W / 2,
    H - 28,
    { align: 'center' }
  );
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
