import {
  AttendanceStatus,
  ExpenseEntry,
  HrBackupPayload,
  LeaveRequest,
  PaymentStatus,
} from '../types/hr';
import {
  calcDaysInclusive,
  calcShiftStats,
  getCycleMonthForDate,
} from './dates';
import { DEFAULT_SETTINGS, isValidEmail, sanitizeIdSegment } from './hrLogic';

interface LegacyEmployee {
  id: number | string;
  name?: string;
  role?: string;
  dept?: string;
  email?: string;
  phone?: string;
  salary?: number;
  code?: string;
  ws?: string;
  we?: string;
  wo?: number;
  att?: boolean;
  jd?: string;
}

interface LegacyTimeEntry {
  i?: string;
  o?: string;
  pf?: string;
  pt?: string;
  n?: string;
}

interface LegacyLeave {
  id: number | string;
  emp: number | string;
  type?: string;
  from?: string;
  to?: string;
  reason?: string;
  status?: string;
}

interface LegacyExpense {
  id: number | string;
  emp: number | string;
  type?: string;
  note?: string;
  amt?: number;
  date?: string;
}

interface LegacyBackup {
  emps?: LegacyEmployee[];
  att?: Record<string, Record<string, string>>;
  tm?: Record<string, Record<string, LegacyTimeEntry>>;
  leaves?: LegacyLeave[];
  exp?: LegacyExpense[];
  paid?: Record<string, string | { status?: string; date?: string }>;
  rec?: Array<{
    id?: number | string;
    name?: string;
    pos?: string;
    dept?: string;
    email?: string;
    phone?: string;
    stage?: string;
    notes?: string;
  }>;
  set?: {
    cs?: number;
    co?: string;
    addr?: string;
    sign?: string;
    wt?: string;
    ot?: string;
    logo?: {
      d?: string;
      w?: number;
      h?: number;
    };
  };
}

const VALID_ATT_STATUSES = new Set<AttendanceStatus>([
  'Present',
  'Permission',
  'Half day',
  'Absent',
  'Week off',
  'Public Holiday',
]);

const VALID_LEAVE_TYPES = new Set<LeaveRequest['type']>([
  'Week off',
  'Absent',
  'Casual',
  'Sick',
]);

const VALID_LEAVE_STATUSES = new Set<LeaveRequest['status']>([
  'Pending',
  'Approved',
  'Rejected',
]);

const VALID_EXPENSE_TYPES = new Set<ExpenseEntry['type']>([
  'Advance',
  'Purchase',
  'Bonus',
  'Allowance',
  'Deduction',
]);

const VALID_STAGES = new Set<HrBackupPayload['candidates'][number]['stage']>([
  'Applied',
  'Interview',
  'Offer',
  'Hired',
  'Rejected',
]);

function normalizeEmail(raw?: string): string {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (!cleaned || cleaned === '-') return '';
  return isValidEmail(cleaned) ? cleaned.slice(0, 160) : '';
}

function isValidDateStr(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/**
 * Parses either a v2 JSON backup exported from this app OR a legacy HTML HR app
 * backup (`{ emps, att, tm, leaves, exp, paid, set, rec }`).
 */
export function parseBackupJson(rawText: string): {
  payload: HrBackupPayload;
  source: 'v2' | 'legacy';
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup JSON');
  }

  // Native v2 backup format
  if (Array.isArray(parsed.employees)) {
    return {
      payload: parsed as unknown as HrBackupPayload,
      source: 'v2',
    };
  }

  // Legacy HTML app backup format
  if (!Array.isArray(parsed.emps)) {
    throw new Error('Unrecognized backup format');
  }

  const legacy = parsed as unknown as LegacyBackup;
  const cycleStartDay = Math.min(28, Math.max(1, Math.floor(Number(legacy.set?.cs) || 5)));

  const settings: HrBackupPayload['settings'] = {
    companyName: String(legacy.set?.co || 'iBionic HR').trim().slice(0, 120) || 'iBionic HR',
    address: String(legacy.set?.addr || '').trim().slice(0, 400),
    signatory: String(legacy.set?.sign || '').trim().slice(0, 120),
    cycleStartDay,
    welcomeTemplate: String(legacy.set?.wt || DEFAULT_SETTINGS.welcomeTemplate).slice(0, 4000),
    offerTemplate: String(legacy.set?.ot || DEFAULT_SETTINGS.offerTemplate).slice(0, 4000),
    ...(legacy.set?.logo?.d && legacy.set.logo.d.length <= 120000
      ? {
          logoDataUrl: legacy.set.logo.d,
          logoWidth: Math.min(2000, Math.max(0, Number(legacy.set.logo.w) || 0)),
          logoHeight: Math.min(2000, Math.max(0, Number(legacy.set.logo.h) || 0)),
        }
      : {}),
  };

  const empIdMap = new Map<string, HrBackupPayload['employees'][number]>();
  const employees: HrBackupPayload['employees'] = (legacy.emps || []).map((e, idx) => {
    const rawId = String(e.id ?? idx + 1);
    const id = sanitizeIdSegment(`emp_${rawId}`);
    const code =
      String(e.code || `IBI-EMP-${String(idx + 1).padStart(3, '0')}`)
        .replace(/[^A-Za-z0-9\-_]/g, '')
        .slice(0, 32) || `IBI-EMP-${String(idx + 1).padStart(3, '0')}`;
    const mapped: HrBackupPayload['employees'][number] = {
      id,
      code,
      name: String(e.name || 'Unnamed').trim().slice(0, 120),
      role: String(e.role || '-').trim().slice(0, 80) || '-',
      dept: String(e.dept || 'General').trim().slice(0, 80) || 'General',
      email: normalizeEmail(e.email),
      phone: String(e.phone || '').trim().slice(0, 30),
      salary: Math.min(100_000_000, Math.max(0, Number(e.salary) || 0)),
      workStart: String(e.ws || '').trim().slice(0, 10),
      workEnd: String(e.we || '').trim().slice(0, 10),
      weekOffLimit: Math.min(10, Math.max(0, Math.floor(Number(e.wo) || 0))),
      attendanceEnabled: e.att !== false,
      joiningDate: e.jd && isValidDateStr(e.jd) ? e.jd : '',
      status: 'Active',
    };
    empIdMap.set(rawId, mapped);
    return mapped;
  });

  const attendance: HrBackupPayload['attendance'] = [];
  for (const [dateStr, dayMap] of Object.entries(legacy.att || {})) {
    if (!isValidDateStr(dateStr) || !dayMap || typeof dayMap !== 'object') continue;
    const tmDay = legacy.tm?.[dateStr] || {};
    for (const [rawEmpId, rawStatus] of Object.entries(dayMap)) {
      const emp = empIdMap.get(String(rawEmpId));
      if (!emp) continue;
      const status = VALID_ATT_STATUSES.has(rawStatus as AttendanceStatus)
        ? (rawStatus as AttendanceStatus)
        : 'Present';
      const tm = tmDay[rawEmpId] || {};
      const isTimed =
        status === 'Present' || status === 'Permission' || status === 'Half day';
      const inTime = isTimed ? String(tm.i || '').trim().slice(0, 10) : '';
      const outTime = isTimed ? String(tm.o || '').trim().slice(0, 10) : '';
      const permFrom = isTimed ? String(tm.pf || '').trim().slice(0, 10) : '';
      const permTo = isTimed ? String(tm.pt || '').trim().slice(0, 10) : '';
      const stats = isTimed
        ? calcShiftStats(inTime, outTime, permFrom, permTo, emp.workStart, emp.workEnd)
        : { workedMinutes: 0, lateMinutes: 0, overtimeMinutes: 0 };
      attendance.push({
        id: sanitizeIdSegment(`${dateStr}_${emp.id}`),
        date: dateStr,
        cycleMonth: getCycleMonthForDate(dateStr, cycleStartDay),
        employeeId: emp.id,
        employeeEmail: emp.email,
        employeeName: emp.name,
        employeeCode: emp.code,
        dept: emp.dept,
        status,
        inTime,
        outTime,
        permFrom,
        permTo,
        notes: String(tm.n || '').trim().slice(0, 300),
        workedMinutes: Math.min(1440, Math.max(0, stats.workedMinutes || 0)),
        lateMinutes: Math.min(1440, Math.max(0, stats.lateMinutes || 0)),
        overtimeMinutes: Math.min(1440, Math.max(0, stats.overtimeMinutes || 0)),
        locked: true,
      });
    }
  }

  const leaves: HrBackupPayload['leaves'] = [];
  for (const lv of legacy.leaves || []) {
    const emp = empIdMap.get(String(lv.emp));
    if (!emp || !lv.from || !lv.to || !isValidDateStr(lv.from) || !isValidDateStr(lv.to)) {
      continue;
    }
    const fromDate = lv.from <= lv.to ? lv.from : lv.to;
    const toDate = lv.to >= lv.from ? lv.to : lv.from;
    const type = VALID_LEAVE_TYPES.has(lv.type as LeaveRequest['type'])
      ? (lv.type as LeaveRequest['type'])
      : 'Week off';
    const status = VALID_LEAVE_STATUSES.has(lv.status as LeaveRequest['status'])
      ? (lv.status as LeaveRequest['status'])
      : 'Pending';
    leaves.push({
      id: sanitizeIdSegment(`lv_${lv.id}`),
      employeeId: emp.id,
      employeeEmail: emp.email,
      employeeName: emp.name,
      dept: emp.dept,
      type,
      fromDate,
      toDate,
      days: Math.max(1, calcDaysInclusive(fromDate, toDate)),
      reason: String(lv.reason || '').trim().slice(0, 400),
      status,
    });
  }

  const expenses: HrBackupPayload['expenses'] = [];
  for (const ex of legacy.exp || []) {
    const emp = empIdMap.get(String(ex.emp));
    const amount = Number(ex.amt) || 0;
    if (!emp || !ex.date || !isValidDateStr(ex.date) || amount <= 0) continue;
    const type = VALID_EXPENSE_TYPES.has(ex.type as ExpenseEntry['type'])
      ? (ex.type as ExpenseEntry['type'])
      : 'Advance';
    expenses.push({
      id: sanitizeIdSegment(`exp_${ex.id}`),
      employeeId: emp.id,
      employeeEmail: emp.email,
      employeeName: emp.name,
      dept: emp.dept,
      type,
      note: String(ex.note || '').trim().slice(0, 240),
      amount: Math.min(100_000_000, Math.max(0.01, amount)),
      date: ex.date,
      cycleMonth: getCycleMonthForDate(ex.date, cycleStartDay),
    });
  }

  const payrollRecords: HrBackupPayload['payrollRecords'] = [];
  for (const [key, val] of Object.entries(legacy.paid || {})) {
    const match = /^(\d{4}-\d{2})_(.+)$/.exec(key);
    if (!match) continue;
    const [, cycleMonth, rawEmpId] = match;
    const emp = empIdMap.get(rawEmpId);
    if (!emp) continue;
    const status: PaymentStatus =
      (typeof val === 'string' ? val : val?.status) === 'Paid' ? 'Paid' : 'Pending';
    payrollRecords.push({
      id: sanitizeIdSegment(`${cycleMonth}_${emp.id}`),
      cycleMonth,
      employeeId: emp.id,
      employeeEmail: emp.email,
      status,
      paidDate:
        typeof val === 'object' && val?.date && isValidDateStr(val.date) ? val.date : '',
      paymentMode: '',
      reference: '',
    });
  }

  const candidates: HrBackupPayload['candidates'] = (legacy.rec || []).map((c, idx) => ({
    id: sanitizeIdSegment(`cand_${c.id ?? idx + 1}`),
    name: String(c.name || 'Unnamed').trim().slice(0, 120),
    pos: String(c.pos || '-').trim().slice(0, 80) || '-',
    dept: String(c.dept || '').trim().slice(0, 80),
    email: normalizeEmail(c.email),
    phone: String(c.phone || '').trim().slice(0, 30),
    expectedSalary: 0,
    stage: VALID_STAGES.has(c.stage as HrBackupPayload['candidates'][number]['stage'])
      ? (c.stage as HrBackupPayload['candidates'][number]['stage'])
      : 'Applied',
    notes: String(c.notes || '').trim().slice(0, 400),
  }));

  return {
    source: 'legacy',
    payload: {
      version: 2,
      exportedAt: new Date().toISOString(),
      settings,
      roleConfigs: [],
      members: [],
      employees,
      attendance,
      leaves,
      expenses,
      payrollRecords,
      candidates,
      holidays: [],
    },
  };
}
