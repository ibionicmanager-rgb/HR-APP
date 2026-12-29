import {
  AttendanceRecord,
  CompanySettings,
  Employee,
  ExpenseEntry,
  Holiday,
  LeaveRequest,
  PayrollRecord,
  PayrollRow,
  RoleConfig,
  TabId,
} from '../types/hr';
import {
  formatDDMMYYYY,
  formatShiftLabel,
  getCycleForMonth,
  getCycleMonthForDate,
  getLocalToday,
  shiftMonth,
} from './dates';

export const TAB_DEFS: Array<{ id: TabId; label: string; group: string }> = [
  { id: 'dash', label: 'Dashboard', group: 'Overview' },
  { id: 'att', label: 'Attendance', group: 'Daily Ops' },
  { id: 'aed', label: 'Edit Attendance', group: 'Daily Ops' },
  { id: 'leave', label: 'Leave', group: 'Daily Ops' },
  { id: 'reg', label: 'Regularization', group: 'Daily Ops' },
  { id: 'hol', label: 'Holidays', group: 'Daily Ops' },
  { id: 'task-assign', label: 'Assign Task', group: 'Tasks' },
  { id: 'task-all', label: 'All Tasks', group: 'Tasks' },
  { id: 'task-review', label: 'Review Task Report', group: 'Tasks' },
  { id: 'task-my', label: 'My Tasks', group: 'Tasks' },
  { id: 'task-report', label: 'Report Task', group: 'Tasks' },
  { id: 'emp', label: 'Employees', group: 'People' },
  { id: 'rec', label: 'Hiring', group: 'People' },
  { id: 'exp', label: 'Expenses', group: 'Finance' },
  { id: 'pay', label: 'Payroll', group: 'Finance' },
  { id: 'rep', label: 'Reports', group: 'Finance' },
  { id: 'set', label: 'Settings', group: 'System' },
];

export const DEFAULT_SETTINGS: CompanySettings = {
  companyName: 'iBionic HR',
  address: '',
  signatory: '',
  cycleStartDay: 5,
  welcomeTemplate:
    'Dear {name},\n\nWelcome to {company}! We are delighted to have you join our team as {role}. Your Employee ID is {id}.\n\nWe wish you a rewarding journey with us.\n\nWarm regards,\n{signatory}\n{company}',
  offerTemplate:
    'Date: {date}\n\nDear {name},\n\nWe are pleased to offer you the position of {role} at {company}, with effect from {joining}. Your monthly salary will be Rs. {salary}.\n\nPlease sign and return a copy of this letter as your acceptance.\n\nSincerely,\n{signatory}\n{company}',
};

export const DEFAULT_ROLE_CONFIGS: RoleConfig[] = [
  {
    id: 'manager',
    name: 'Manager',
    allowedTabs: [
      'dash',
      'emp',
      'att',
      'aed',
      'leave',
      'reg',
      'hol',
      'task-assign',
      'task-all',
      'task-review',
      'exp',
      'rec',
      'rep',
    ],
  },
  {
    id: 'staff',
    name: 'Staff',
    allowedTabs: ['att', 'leave', 'reg', 'hol', 'task-my', 'task-report'],
  },
];

export function isUnlimitedWeekOffDept(dept?: string): boolean {
  const norm = String(dept || '').trim().toLowerCase();
  return norm === 'admin' || norm === 'accountant';
}

export function getWeekOffLimit(emp?: Employee | null): number {
  if (!emp || isUnlimitedWeekOffDept(emp.dept)) return 0;
  const n = Number(emp.weekOffLimit || 0);
  return n >= 1 && n <= 5 ? n : 0;
}

export function countWeekOffsInCycle(
  employeeId: string,
  targetDate: string,
  cycleStartDay: number,
  attendanceMap: Map<string, AttendanceRecord>
): number {
  const cycleMonth = getCycleMonthForDate(targetDate, cycleStartDay);
  const { dates } = getCycleForMonth(cycleMonth, cycleStartDay);
  let count = 0;
  for (const d of dates) {
    if (d === targetDate) continue;
    const rec = attendanceMap.get(`${d}_${employeeId}`);
    if (rec?.status === 'Week off') count += 1;
  }
  return count;
}

export function getNextEmployeeCode(employees: Employee[]): string {
  let maxNum = 0;
  for (const emp of employees) {
    const match = /(\d+)$/.exec(emp.code || '');
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `IBI-EMP-${String(maxNum + 1).padStart(3, '0')}`;
}

export function isValidEmail(email?: string): boolean {
  if (!email) return false;
  const s = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

export function fillLetterTemplate(
  template: string,
  employee: Employee,
  settings: CompanySettings,
  joiningDate?: string
): string {
  return template
    .replace(/\{name\}/g, employee.name)
    .replace(/\{role\}/g, employee.role || '-')
    .replace(/\{dept\}/g, employee.dept || '-')
    .replace(/\{id\}/g, employee.code)
    .replace(/\{salary\}/g, Number(employee.salary || 0).toLocaleString('en-IN'))
    .replace(/\{company\}/g, settings.companyName || 'Company')
    .replace(/\{date\}/g, formatDDMMYYYY(getLocalToday()))
    .replace(/\{joining\}/g, formatDDMMYYYY(joiningDate || employee.joiningDate || getLocalToday()))
    .replace(/\{hours\}/g, formatShiftLabel(employee.workStart, employee.workEnd))
    .replace(/\{signatory\}/g, settings.signatory || '');
}

export function resolveDayDisplayStatus(
  date: string,
  employeeId: string,
  attendanceMap: Map<string, AttendanceRecord>,
  holidaysMap: Map<string, Holiday>,
  leaves: LeaveRequest[]
): {
  label: string;
  key: 'present' | 'out-pending' | 'permission' | 'half-day' | 'absent' | 'absent-pending' | 'week-off' | 'week-off-pending' | 'holiday' | 'none';
  record?: AttendanceRecord;
  pendingLeave?: LeaveRequest;
} {
  const rec = attendanceMap.get(`${date}_${employeeId}`);
  if (rec) {
    const outMissing =
      (rec.status === 'Present' || rec.status === 'Half day' || rec.status === 'Permission') &&
      !rec.outTime;
    if (outMissing) return { label: `${rec.status} (OUT pending)`, key: 'out-pending', record: rec };
    if (rec.status === 'Present') return { label: 'Present', key: 'present', record: rec };
    if (rec.status === 'Permission') return { label: 'Permission', key: 'permission', record: rec };
    if (rec.status === 'Half day') return { label: 'Half day', key: 'half-day', record: rec };
    if (rec.status === 'Absent') return { label: 'Absent', key: 'absent', record: rec };
    if (rec.status === 'Week off') return { label: 'Week off', key: 'week-off', record: rec };
    if (rec.status === 'Public Holiday') return { label: 'Public Holiday', key: 'holiday', record: rec };
  }

  const holiday = holidaysMap.get(date);
  if (holiday) {
    return { label: `Holiday: ${holiday.name}`, key: 'holiday' };
  }

  const pending = leaves.find(
    (l) =>
      l.employeeId === employeeId &&
      l.status === 'Pending' &&
      l.fromDate <= date &&
      l.toDate >= date
  );
  if (pending) {
    if (pending.type === 'Week off') {
      return { label: 'Week off (Pending)', key: 'week-off-pending', pendingLeave: pending };
    }
    return { label: `${pending.type} (Pending)`, key: 'absent-pending', pendingLeave: pending };
  }

  return { label: '-', key: 'none' };
}

/**
 * Single source of truth for Payroll, Salary Report, AND Payslip PDF/Preview/Share.
 * Fixes the original HTML mismatch bug where Advances & Purchases were omitted from Payslips.
 */
function computeRawCycleForEmployee(
  employee: Employee,
  cycleMonth: string,
  cycleStartDay: number,
  attendanceMap: Map<string, AttendanceRecord>,
  expenses: ExpenseEntry[],
  payrollRecordsMap: Map<string, PayrollRecord>,
  holidaysMap: Map<string, Holiday>,
  carriedForwardIn: number
): PayrollRow {
  const cycle = getCycleForMonth(cycleMonth, cycleStartDay);
  const daysInCycle = cycle.dates.length || 30;

  let presentDays = 0;
  let permissionDays = 0;
  let halfDays = 0;
  let weekOffDays = 0;
  let holidayDays = 0;
  let absentDays = 0;

  for (const d of cycle.dates) {
    if (!employee.attendanceEnabled) continue;
    const rec = attendanceMap.get(`${d}_${employee.id}`);
    if (rec) {
      if (rec.status === 'Present') presentDays += 1;
      else if (rec.status === 'Permission') permissionDays += 1;
      else if (rec.status === 'Half day') {
        halfDays += 1;
        absentDays += 0.5;
      } else if (rec.status === 'Absent') absentDays += 1;
      else if (rec.status === 'Week off') weekOffDays += 1;
      else if (rec.status === 'Public Holiday') holidayDays += 1;
    } else if (holidaysMap.has(d)) {
      holidayDays += 1;
    }
  }

  const empExpenses = expenses
    .filter(
      (x) =>
        x.employeeId === employee.id &&
        x.date >= cycle.startDate &&
        x.date <= cycle.endDate
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  let advance = 0;
  let purchase = 0;
  let bonus = 0;
  let allowance = 0;
  let otherDeduction = 0;

  for (const x of empExpenses) {
    const amt = Number(x.amount || 0);
    if (x.type === 'Advance') advance += amt;
    else if (x.type === 'Purchase') purchase += amt;
    else if (x.type === 'Bonus') bonus += amt;
    else if (x.type === 'Allowance') allowance += amt;
    else if (x.type === 'Deduction') otherDeduction += amt;
  }

  const basicSalary = Number(employee.salary || 0);
  const totalEarnings = basicSalary + bonus + allowance;
  const absentCut = (basicSalary / daysInCycle) * absentDays;
  const safeCarryIn = Math.max(0, carriedForwardIn || 0);
  const totalDeductions = absentCut + advance + purchase + otherDeduction + safeCarryIn;
  const rawNet = totalEarnings - totalDeductions;
  const carriedForwardOut = rawNet < 0 ? Math.abs(rawNet) : 0;
  const netPay = rawNet < 0 ? 0 : rawNet;
  const paidDays = Math.max(0, daysInCycle - absentDays);

  const payRec = payrollRecordsMap.get(`${cycleMonth}_${employee.id}`);

  return {
    employee,
    cycleMonth,
    daysInCycle,
    presentDays,
    permissionDays,
    halfDays,
    weekOffDays,
    holidayDays,
    absentDays,
    paidDays,
    basicSalary,
    bonus,
    allowance,
    totalEarnings,
    absentCut,
    advance,
    purchase,
    otherDeduction,
    carriedForwardIn: safeCarryIn,
    carriedForwardOut,
    totalDeductions,
    netPay,
    status: payRec?.status || 'Pending',
    paidDate: payRec?.paidDate || '',
    paymentMode: payRec?.paymentMode || '',
    reference: payRec?.reference || '',
    expenses: empExpenses,
  };
}

/**
 * Single source of truth for Payroll & Salary Report.
 * Automatically carries any negative Net Payable balance forward to the next cycle month
 * as a deduction (`carriedForwardIn`), capping the current month's payable amount at 0.
 */
export function computePayrollForCycle(
  cycleMonth: string,
  cycleStartDay: number,
  employees: Employee[],
  attendanceMap: Map<string, AttendanceRecord>,
  expenses: ExpenseEntry[],
  payrollRecordsMap: Map<string, PayrollRecord>,
  holidaysMap: Map<string, Holiday>
): PayrollRow[] {
  const empIdSet = new Set(employees.map((e) => e.id));
  const minLookbackMonth = shiftMonth(cycleMonth, -24);
  let earliestMonth = cycleMonth;

  for (const ex of expenses) {
    if (!empIdSet.has(ex.employeeId) || !ex.date) continue;
    const m = ex.cycleMonth || getCycleMonthForDate(ex.date, cycleStartDay);
    if (m < earliestMonth && m >= minLookbackMonth) {
      earliestMonth = m;
    }
  }

  for (const rec of attendanceMap.values()) {
    if (!empIdSet.has(rec.employeeId) || !rec.date) continue;
    const m = rec.cycleMonth || getCycleMonthForDate(rec.date, cycleStartDay);
    if (m < earliestMonth && m >= minLookbackMonth) {
      earliestMonth = m;
    }
  }

  const carryMap = new Map<string, number>();

  // Roll forward negative balances month-by-month up to the month before cycleMonth
  let cursor = earliestMonth;
  let guard = 0;
  while (cursor < cycleMonth && guard < 25) {
    for (const employee of employees) {
      const carryIn = carryMap.get(employee.id) || 0;
      const row = computeRawCycleForEmployee(
        employee,
        cursor,
        cycleStartDay,
        attendanceMap,
        expenses,
        payrollRecordsMap,
        holidaysMap,
        carryIn
      );
      carryMap.set(employee.id, row.carriedForwardOut);
    }
    cursor = shiftMonth(cursor, 1);
    guard += 1;
  }

  return employees.map((employee) =>
    computeRawCycleForEmployee(
      employee,
      cycleMonth,
      cycleStartDay,
      attendanceMap,
      expenses,
      payrollRecordsMap,
      holidaysMap,
      carryMap.get(employee.id) || 0
    )
  );
}

export interface PayslipSummary {
  basicSalary: number;
  grossEarnings: number;
  absentDays: number;
  absentCut: number;
  totalDeductions: number;
  netPay: number;
}

/**
 * Single source of truth for Payslip PDF, preview, and WhatsApp/email text.
 * Intentionally excludes Expenses (Advance, Purchase, Bonus, Allowance, Deduction).
 */
export function getPayslipSummary(row: PayrollRow): PayslipSummary {
  const basicSalary = Number(row.basicSalary || 0);
  const absentDays = Number(row.absentDays || 0);
  const absentCut = Number(row.absentCut || 0);
  const grossEarnings = basicSalary;
  const totalDeductions = absentCut;
  const netPay = grossEarnings - totalDeductions;
  return {
    basicSalary,
    grossEarnings,
    absentDays,
    absentCut,
    totalDeductions,
    netPay,
  };
}

export function buildPayslipSummaryText(
  row: PayrollRow,
  settings: CompanySettings,
  cycleLabel: string
): string {
  const slip = getPayslipSummary(row);
  const fmt = (n: number) =>
    Number(n || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const lines = [
    `${settings.companyName || 'Company'} — Salary Slip`,
    `Pay Period: ${cycleLabel}`,
    `Employee: ${row.employee.name} (${row.employee.code})`,
    `Department: ${row.employee.dept || '-'} | Role: ${row.employee.role || '-'}`,
    `Paid Days: ${row.paidDays} of ${row.daysInCycle} (Absent: ${slip.absentDays} d)`,
    '',
    `Earnings`,
    `- Basic Salary: Rs. ${fmt(slip.basicSalary)}`,
    `Gross Earnings: Rs. ${fmt(slip.grossEarnings)}`,
    '',
    `Deductions`,
    `- Loss of Pay (${slip.absentDays} d): Rs. ${fmt(slip.absentCut)}`,
    `Total Deductions: Rs. ${fmt(slip.totalDeductions)}`,
    '',
    `Net Payable: Rs. ${fmt(slip.netPay)}`,
    `Status: ${row.status}${row.paidDate ? ` (${formatDDMMYYYY(row.paidDate)}${row.paymentMode ? ` · ${row.paymentMode}` : ''})` : ''}`,
    '',
    `Regards,`,
    settings.signatory || settings.companyName || 'HR Department',
  ];
  return lines.join('\n');
}

export function sanitizeIdSegment(str: string): string {
  return str.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'id';
}
