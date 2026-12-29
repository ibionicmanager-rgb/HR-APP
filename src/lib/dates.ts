/**
 * Local-timezone safe date and time utilities.
 * Avoids the UTC midnight shifting bug (e.g. IST 00:00–05:30 showing yesterday).
 */

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toLocalDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function getLocalToday(): string {
  return toLocalDateStr(new Date());
}

export function addDaysLocal(dateStr: string, offset: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + offset);
  return toLocalDateStr(dt);
}

export function formatDDMMYYYY(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
  return `${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}/${dateStr.slice(0, 4)}`;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function getDayShort(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  return DAY_NAMES[parseLocalDate(dateStr).getDay()] || '';
}

export function calcDaysInclusive(fromDate: string, toDate: string): number {
  if (!fromDate || !toDate || toDate < fromDate) return 1;
  const a = parseLocalDate(fromDate).getTime();
  const b = parseLocalDate(toDate).getTime();
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

export function expandDateRange(fromDate: string, toDate: string, maxDays = 62): string[] {
  if (!fromDate || !toDate) return [];
  const end = toDate < fromDate ? fromDate : toDate;
  const dates: string[] = [];
  let cur = fromDate;
  while (cur <= end && dates.length < maxDays) {
    dates.push(cur);
    cur = addDaysLocal(cur, 1);
  }
  return dates;
}

export function getCycleMonthForDate(dateStr: string, cycleStartDay: number): string {
  const sd = Math.min(28, Math.max(1, Math.floor(cycleStartDay || 5)));
  const y = Number(dateStr.slice(0, 4));
  let m = Number(dateStr.slice(5, 7));
  const d = Number(dateStr.slice(8, 10));
  let year = y;
  if (d < sd) {
    m -= 1;
    if (m < 1) {
      m = 12;
      year -= 1;
    }
  }
  return `${year}-${pad2(m)}`;
}

export function getCurrentCycleMonth(cycleStartDay: number): string {
  return getCycleMonthForDate(getLocalToday(), cycleStartDay);
}

export function shiftMonth(monthStr: string, delta: number): string {
  const y = Number(monthStr.slice(0, 4));
  const m = Number(monthStr.slice(5, 7));
  const dt = new Date(y, m - 1 + delta, 1, 12, 0, 0, 0);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`;
}

export interface CycleRange {
  month: string;
  startDate: string;
  endDate: string;
  dates: string[];
  label: string;
}

export function getCycleForMonth(monthStr: string, cycleStartDay: number): CycleRange {
  const sd = Math.min(28, Math.max(1, Math.floor(cycleStartDay || 5)));
  const y = Number(monthStr.slice(0, 4));
  const m = Number(monthStr.slice(5, 7));
  const start = new Date(y, m - 1, sd, 12, 0, 0, 0);
  const end = new Date(y, m, sd - 1, 12, 0, 0, 0);
  const dates: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    dates.push(toLocalDateStr(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  return {
    month: monthStr,
    startDate,
    endDate,
    dates,
    label: `${formatDDMMYYYY(startDate)} to ${formatDDMMYYYY(endDate)}`,
  };
}

export function monthLabel(monthStr: string): string {
  const y = Number(monthStr.slice(0, 4));
  const m = Number(monthStr.slice(5, 7));
  if (!y || !m) return monthStr;
  return new Date(y, m - 1, 1, 12, 0, 0, 0).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatTime12(timeStr?: string): string {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return '';
  const [hRaw, min] = timeStr.split(':');
  const hNum = Number(hRaw);
  const suffix = hNum >= 12 ? 'PM' : 'AM';
  const h12 = hNum % 12 || 12;
  return `${pad2(h12)}:${min} ${suffix}`;
}

export function timeToMinutes(timeStr?: string): number | null {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

export function calcMinutesDiff(start?: string, end?: string): number {
  const a = timeToMinutes(start);
  const b = timeToMinutes(end);
  if (a === null || b === null) return 0;
  let diff = b - a;
  if (diff < 0) diff += 1440; // overnight shift support
  return diff;
}

export function calcWorkedMinutes(
  inTime?: string,
  outTime?: string,
  permFrom?: string,
  permTo?: string
): number {
  if (!inTime || !outTime) return 0;
  let total = calcMinutesDiff(inTime, outTime);
  if (permFrom && permTo) {
    total = Math.max(0, total - calcMinutesDiff(permFrom, permTo));
  }
  return Math.min(1440, Math.max(0, total));
}

export function calcShiftStats(
  inTime?: string,
  outTime?: string,
  permFrom?: string,
  permTo?: string,
  workStart?: string,
  workEnd?: string
): { workedMinutes: number; lateMinutes: number; overtimeMinutes: number } {
  const workedMinutes = calcWorkedMinutes(inTime, outTime, permFrom, permTo);
  let lateMinutes = 0;
  let overtimeMinutes = 0;

  const schedStart = timeToMinutes(workStart);
  const actualIn = timeToMinutes(inTime);
  if (schedStart !== null && actualIn !== null) {
    const delta = actualIn - schedStart;
    if (delta > 0 && delta < 720) {
      lateMinutes = delta;
    }
  }

  if (workStart && workEnd && workedMinutes > 0) {
    const scheduledMinutes = calcMinutesDiff(workStart, workEnd);
    if (scheduledMinutes > 0 && workedMinutes > scheduledMinutes) {
      overtimeMinutes = Math.min(1440, workedMinutes - scheduledMinutes);
    }
  }

  return { workedMinutes, lateMinutes, overtimeMinutes };
}

export function formatDuration(minutes?: number): string {
  if (!minutes || minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${pad2(m)}`;
}

export function formatShiftLabel(workStart?: string, workEnd?: string): string {
  if (!workStart || !workEnd) return 'Not set';
  const mins = calcMinutesDiff(workStart, workEnd);
  return `${formatTime12(workStart)} – ${formatTime12(workEnd)} (${formatDuration(mins)} hrs)`;
}

export function formatPermissionRange(permFrom?: string, permTo?: string): string {
  if (!permFrom || !permTo) return '';
  return `${formatTime12(permFrom)} – ${formatTime12(permTo)}`;
}

export function formatINR(amount: number): string {
  return Number(Math.round(amount || 0)).toLocaleString('en-IN');
}

export function formatINR2(amount: number): string {
  return Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function amountInWords(amount: number): string {
  const n = Math.abs(Math.round(amount || 0));
  if (!n) return 'Zero';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x: number) => (x < 20 ? ones[x] : tens[Math.floor(x / 10)] + (x % 10 ? ` ${ones[x % 10]}` : ''));
  const three = (x: number) =>
    (x > 99 ? `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? ' ' : ''}` : '') + (x % 100 ? two(x % 100) : '');

  const out: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor(n / 100_000) % 100;
  const thousand = Math.floor(n / 1_000) % 100;
  const rest = n % 1_000;
  if (crore) out.push(`${three(crore)} Crore`);
  if (lakh) out.push(`${two(lakh)} Lakh`);
  if (thousand) out.push(`${two(thousand)} Thousand`);
  if (rest) out.push(three(rest));
  return out.join(' ');
}
