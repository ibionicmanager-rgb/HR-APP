export type TabId =
  | 'dash'
  | 'emp'
  | 'att'
  | 'aed'
  | 'leave'
  | 'reg'
  | 'hol'
  | 'task-assign'
  | 'task-all'
  | 'task-review'
  | 'task-my'
  | 'task-report'
  | 'exp'
  | 'pay'
  | 'rec'
  | 'rep'
  | 'set';

export type TaskStatus =
  | 'Pending'
  | 'In Progress'
  | 'Waiting for Review'
  | 'Completed';

export type TaskPriority = 'Low' | 'Medium' | 'High';

export type AttendanceStatus =
  | 'Present'
  | 'Permission'
  | 'Half day'
  | 'Absent'
  | 'Week off'
  | 'Public Holiday';

export type LeaveType = 'Week off' | 'Absent' | 'Casual' | 'Sick';
export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected';
export type RegularizationStatus = 'Pending' | 'Approved' | 'Rejected';

export type ExpenseType =
  | 'Advance'
  | 'Purchase'
  | 'Bonus'
  | 'Allowance'
  | 'Deduction';

export type CandidateStage =
  | 'Applied'
  | 'Interview'
  | 'Offer'
  | 'Hired'
  | 'Rejected';

export type PaymentMode = 'Bank Transfer' | 'UPI' | 'Cash' | 'Cheque' | '';
export type PaymentStatus = 'Pending' | 'Paid';
export type EmployeeStatus = 'Active' | 'Inactive';
export type HolidayType = 'Public Holiday' | 'Company Holiday';

export interface CompanySettings {
  companyName: string;
  address: string;
  signatory: string;
  cycleStartDay: number;
  welcomeTemplate: string;
  offerTemplate: string;
  logoDataUrl?: string;
  logoWidth?: number;
  logoHeight?: number;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface RoleConfig {
  id: string;
  name: string;
  allowedTabs: TabId[];
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface MemberAccess {
  email: string;
  displayName: string;
  role: string;
  employeeId?: string;
  authUid?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface Employee {
  id: string;
  code: string;
  name: string;
  role: string;
  dept: string;
  email: string;
  phone?: string;
  salary: number;
  workStart?: string;
  workEnd?: string;
  weekOffLimit: number;
  attendanceEnabled: boolean;
  joiningDate?: string;
  status: EmployeeStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy?: string;
}

export interface AttendanceRecord {
  id: string; // `${date}_${employeeId}`
  date: string;
  cycleMonth: string;
  employeeId: string;
  employeeEmail: string;
  employeeName: string;
  employeeCode: string;
  dept: string;
  status: AttendanceStatus;
  inTime?: string;
  outTime?: string;
  permFrom?: string;
  permTo?: string;
  notes?: string;
  workedMinutes?: number;
  lateMinutes?: number;
  overtimeMinutes?: number;
  locked: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeEmail: string;
  employeeName: string;
  dept: string;
  type: LeaveType;
  fromDate: string;
  toDate: string;
  days: number;
  reason?: string;
  status: LeaveStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface AttendanceRegularization {
  id: string;
  employeeId: string;
  employeeEmail: string;
  employeeName: string;
  employeeCode: string;
  dept: string;
  date: string;
  requestedStatus: Exclude<AttendanceStatus, 'Public Holiday'>;
  inTime?: string;
  outTime?: string;
  permFrom?: string;
  permTo?: string;
  reason: string;
  status: RegularizationStatus;
  reviewerNote?: string;
  reviewedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface ExpenseEntry {
  id: string;
  employeeId: string;
  employeeEmail: string;
  employeeName: string;
  dept: string;
  type: ExpenseType;
  note?: string;
  amount: number;
  date: string;
  cycleMonth: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface PayrollRecord {
  id: string; // `${cycleMonth}_${employeeId}`
  cycleMonth: string;
  employeeId: string;
  employeeEmail: string;
  status: PaymentStatus;
  paidDate?: string;
  paymentMode?: PaymentMode;
  reference?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface Candidate {
  id: string;
  name: string;
  pos: string;
  dept?: string;
  email?: string;
  phone?: string;
  expectedSalary?: number;
  stage: CandidateStage;
  notes?: string;
  hiredEmployeeId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  type: HolidayType;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  dueDate: string;
  employeeId: string;
  employeeEmail: string;
  employeeName: string;
  employeeCode: string;
  dept: string;
  assignedByUid: string;
  assignedByName: string;
  status: TaskStatus;
  readyForReport: boolean;
  startedAt?: string;
  completedAt?: string;
  reportNote?: string;
  photoCount: number;
  submittedAt?: string;
  reviewerNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface TaskPhoto {
  id: string; // p0..p9
  index: number;
  name: string;
  dataUrl: string;
  uploadedBy?: string;
  createdAt?: unknown;
}

export interface PayrollRow {
  employee: Employee;
  cycleMonth: string;
  daysInCycle: number;
  presentDays: number;
  permissionDays: number;
  halfDays: number;
  weekOffDays: number;
  holidayDays: number;
  absentDays: number; // includes 0.5 per half day
  paidDays: number;
  basicSalary: number;
  bonus: number;
  allowance: number;
  totalEarnings: number;
  absentCut: number;
  advance: number;
  purchase: number;
  otherDeduction: number;
  carriedForwardIn: number;
  carriedForwardOut: number;
  totalDeductions: number;
  netPay: number;
  status: PaymentStatus;
  paidDate: string;
  paymentMode: PaymentMode;
  reference: string;
  expenses: ExpenseEntry[];
}

export interface HrBackupPayload {
  version: number;
  exportedAt: string;
  settings: Omit<CompanySettings, 'updatedAt' | 'updatedBy'>;
  roleConfigs: Array<{ id: string; name: string; allowedTabs: TabId[] }>;
  members: Array<Omit<MemberAccess, 'createdAt' | 'updatedAt' | 'updatedBy'>>;
  employees: Array<Omit<Employee, 'createdAt' | 'updatedAt' | 'createdBy'>>;
  attendance: Array<Omit<AttendanceRecord, 'createdAt' | 'updatedAt' | 'updatedBy'>>;
  leaves: Array<Omit<LeaveRequest, 'createdAt' | 'updatedAt' | 'updatedBy'>>;
  expenses: Array<Omit<ExpenseEntry, 'createdAt' | 'updatedAt' | 'updatedBy'>>;
  payrollRecords: Array<Omit<PayrollRecord, 'updatedAt' | 'updatedBy'>>;
  candidates: Array<Omit<Candidate, 'createdAt' | 'updatedAt' | 'updatedBy'>>;
  holidays: Array<Omit<Holiday, 'createdAt' | 'updatedAt' | 'updatedBy'>>;
  regularizations?: Array<Omit<AttendanceRegularization, 'createdAt' | 'updatedAt' | 'updatedBy'>>;
}
