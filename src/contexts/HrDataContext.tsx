import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AttendanceRecord,
  AttendanceRegularization,
  AttendanceStatus,
  Candidate,
  CandidateStage,
  CompanySettings,
  Employee,
  ExpenseEntry,
  Holiday,
  HrBackupPayload,
  LeaveRequest,
  LeaveStatus,
  MemberAccess,
  PaymentMode,
  PaymentStatus,
  PayrollRecord,
  RegularizationStatus,
  RoleConfig,
  TabId,
  TaskPhoto,
  TaskPriority,
  TaskRecord,
} from '../types/hr';
import {
  calcDaysInclusive,
  calcShiftStats,
  getCycleMonthForDate,
  getLocalToday,
} from '../lib/dates';
import {
  DEFAULT_ROLE_CONFIGS,
  DEFAULT_SETTINGS,
  sanitizeIdSegment,
} from '../lib/hrLogic';
import { useAuth } from './AuthContext';

interface HrDataContextValue {
  loading: boolean;
  settings: CompanySettings;
  roleConfigs: RoleConfig[];
  members: MemberAccess[];
  employees: Employee[];
  attendance: AttendanceRecord[];
  attendanceMap: Map<string, AttendanceRecord>;
  leaves: LeaveRequest[];
  expenses: ExpenseEntry[];
  payrollRecords: PayrollRecord[];
  payrollRecordsMap: Map<string, PayrollRecord>;
  candidates: Candidate[];
  holidays: Holiday[];
  holidaysMap: Map<string, Holiday>;
  regularizations: AttendanceRegularization[];
  tasks: TaskRecord[];
  saveSettings: (next: Omit<CompanySettings, 'updatedAt' | 'updatedBy'>) => Promise<void>;
  saveRoleConfig: (roleId: string, name: string, allowedTabs: TabId[]) => Promise<void>;
  deleteRoleConfig: (roleId: string) => Promise<void>;
  saveMember: (member: {
    email: string;
    displayName: string;
    role: string;
    employeeId?: string;
    authUid?: string;
    active: boolean;
  }, isExisting: boolean) => Promise<void>;
  deleteMember: (email: string) => Promise<void>;
  saveEmployee: (
    emp: Omit<Employee, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>,
    existingId?: string
  ) => Promise<string>;
  deleteEmployee: (empId: string, cascade: boolean) => Promise<void>;
  saveAttendance: (input: {
    date: string;
    employee: Employee;
    status: AttendanceStatus;
    inTime?: string;
    outTime?: string;
    permFrom?: string;
    permTo?: string;
    notes?: string;
    locked?: boolean;
    isUpdate?: boolean;
    isStaffSelfUpdate?: boolean;
  }) => Promise<void>;
  deleteAttendance: (attId: string) => Promise<void>;
  saveLeave: (
    input: {
      employee: Employee;
      type: LeaveRequest['type'];
      fromDate: string;
      toDate: string;
      reason?: string;
      status?: LeaveStatus;
    },
    existingId?: string
  ) => Promise<void>;
  setLeaveStatus: (leave: LeaveRequest, status: LeaveStatus) => Promise<void>;
  deleteLeave: (leaveId: string) => Promise<void>;
  saveExpense: (
    input: {
      employee: Employee;
      type: ExpenseEntry['type'];
      note?: string;
      amount: number;
      date: string;
    },
    existingId?: string
  ) => Promise<void>;
  deleteExpense: (expId: string) => Promise<void>;
  savePayrollStatus: (input: {
    cycleMonth: string;
    employee: Employee;
    status: PaymentStatus;
    paidDate?: string;
    paymentMode?: PaymentMode;
    reference?: string;
  }) => Promise<void>;
  saveCandidate: (
    input: Omit<Candidate, 'id' | 'createdAt' | 'updatedAt' | 'updatedBy'>,
    existingId?: string
  ) => Promise<string>;
  deleteCandidate: (candId: string) => Promise<void>;
  saveHoliday: (
    input: { date: string; name: string; type: Holiday['type'] },
    existingId?: string
  ) => Promise<void>;
  deleteHoliday: (holidayId: string) => Promise<void>;
  submitRegularization: (input: {
    employee: Employee;
    date: string;
    requestedStatus: Exclude<AttendanceStatus, 'Public Holiday'>;
    inTime?: string;
    outTime?: string;
    permFrom?: string;
    permTo?: string;
    reason: string;
  }) => Promise<void>;
  reviewRegularization: (input: {
    reg: AttendanceRegularization;
    decision: Exclude<RegularizationStatus, 'Pending'>;
    reviewerNote?: string;
  }) => Promise<void>;
  deleteRegularization: (regId: string) => Promise<void>;
  assignTask: (input: {
    employee: Employee;
    title: string;
    description: string;
    priority: TaskPriority;
    dueDate: string;
  }) => Promise<string>;
  startTask: (task: TaskRecord) => Promise<void>;
  markTaskReadyForReport: (task: TaskRecord) => Promise<void>;
  submitTaskReport: (input: {
    task: TaskRecord;
    reportNote: string;
    photos: Array<{ name: string; dataUrl: string }>;
  }) => Promise<void>;
  reviewTaskReport: (input: {
    task: TaskRecord;
    decision: 'Approved' | 'Rejected';
    reviewerNote?: string;
  }) => Promise<void>;
  loadTaskPhotos: (taskId: string) => Promise<TaskPhoto[]>;
  deleteTask: (taskId: string) => Promise<void>;
  seedSampleData: () => Promise<void>;
  exportBackupPayload: () => HrBackupPayload;
  restoreBackupPayload: (
    payload: HrBackupPayload,
    options?: { replaceAll?: boolean }
  ) => Promise<void>;
}

const HrDataContext = createContext<HrDataContextValue | null>(null);

export function HrDataProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady, isAuthorized, isAdmin, isManager } = useAuth();
  const uid = user?.uid || '';
  const userEmail = user?.email?.trim().toLowerCase() || '';

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_SETTINGS);
  const [roleConfigs, setRoleConfigs] = useState<RoleConfig[]>([]);
  const [members, setMembers] = useState<MemberAccess[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [regularizations, setRegularizations] = useState<AttendanceRegularization[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);

  // Gate all real-time Firestore listeners behind authReady + isAuthorized
  useEffect(() => {
    if (!authReady) return;
    if (!isAuthorized || !uid || !userEmail) {
      setEmployees([]);
      setAttendance([]);
      setLeaves([]);
      setExpenses([]);
      setPayrollRecords([]);
      setCandidates([]);
      setHolidays([]);
      setRegularizations([]);
      setTasks([]);
      setMembers([]);
      setRoleConfigs([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubs: Array<() => void> = [];
    let resolvedCount = 0;
    const markResolved = () => {
      resolvedCount += 1;
      if (resolvedCount >= 2) setLoading(false);
    };

    // Company settings
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'company'),
        (snap) => {
          if (snap.exists()) {
            setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as CompanySettings) });
          } else {
            setSettings(DEFAULT_SETTINGS);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/company')
      )
    );

    // Role configs
    unsubs.push(
      onSnapshot(
        query(collection(db, 'roleConfigs'), limit(25)),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoleConfig, 'id'>) }));
          setRoleConfigs(list.length > 0 ? list : DEFAULT_ROLE_CONFIGS);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'roleConfigs')
      )
    );

    // Holidays
    unsubs.push(
      onSnapshot(
        query(collection(db, 'holidays'), limit(100)),
        (snap) => {
          setHolidays(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Holiday, 'id'>) }))
              .sort((a, b) => a.date.localeCompare(b.date))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'holidays')
      )
    );

    // Employees (scoped for Staff to satisfy rule #8 Secure List Queries)
    const empQuery = isManager
      ? query(collection(db, 'employees'), limit(250))
      : query(collection(db, 'employees'), where('email', '==', userEmail), limit(10));
    unsubs.push(
      onSnapshot(
        empQuery,
        (snap) => {
          setEmployees(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Employee, 'id'>) }))
              .sort((a, b) => a.code.localeCompare(b.code))
          );
          markResolved();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
      )
    );

    // Attendance
    const attQuery = isManager
      ? query(collection(db, 'attendance'), limit(1500))
      : query(collection(db, 'attendance'), where('employeeEmail', '==', userEmail), limit(300));
    unsubs.push(
      onSnapshot(
        attQuery,
        (snap) => {
          setAttendance(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }))
          );
          markResolved();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
      )
    );

    // Leaves
    const leaveQuery = isManager
      ? query(collection(db, 'leaves'), limit(500))
      : query(collection(db, 'leaves'), where('employeeEmail', '==', userEmail), limit(100));
    unsubs.push(
      onSnapshot(
        leaveQuery,
        (snap) => {
          setLeaves(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveRequest, 'id'>) }))
              .sort((a, b) => b.fromDate.localeCompare(a.fromDate))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'leaves')
      )
    );

    // Expenses
    const expQuery = isManager
      ? query(collection(db, 'expenses'), limit(500))
      : query(collection(db, 'expenses'), where('employeeEmail', '==', userEmail), limit(100));
    unsubs.push(
      onSnapshot(
        expQuery,
        (snap) => {
          setExpenses(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseEntry, 'id'>) }))
              .sort((a, b) => b.date.localeCompare(a.date))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
      )
    );

    // Payroll Records
    const payQuery = isManager
      ? query(collection(db, 'payrollRecords'), limit(500))
      : query(collection(db, 'payrollRecords'), where('employeeEmail', '==', userEmail), limit(60));
    unsubs.push(
      onSnapshot(
        payQuery,
        (snap) => {
          setPayrollRecords(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PayrollRecord, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'payrollRecords')
      )
    );

    // Attendance Regularizations
    const regQuery = isManager
      ? query(collection(db, 'regularizations'), limit(500))
      : query(collection(db, 'regularizations'), where('employeeEmail', '==', userEmail), limit(100));
    unsubs.push(
      onSnapshot(
        regQuery,
        (snap) => {
          setRegularizations(
            snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AttendanceRegularization, 'id'>),
              }))
              .sort((a, b) => b.date.localeCompare(a.date))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'regularizations')
      )
    );

    // Tasks
    const taskQuery = isManager
      ? query(collection(db, 'tasks'), limit(500))
      : query(collection(db, 'tasks'), where('employeeEmail', '==', userEmail), limit(200));
    unsubs.push(
      onSnapshot(
        taskQuery,
        (snap) => {
          setTasks(
            snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<TaskRecord, 'id'>),
              }))
              .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || '') || b.id.localeCompare(a.id))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
      )
    );

    // Candidates (Manager/Admin only)
    if (isManager) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'candidates'), limit(300)),
          (snap) => {
            setCandidates(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Candidate, 'id'>) }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'candidates')
        )
      );
    } else {
      setCandidates([]);
    }

    // Members allowlist (Admin only)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'members'), limit(200)),
          (snap) => {
            setMembers(snap.docs.map((d) => d.data() as MemberAccess));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'members')
        )
      );
    } else {
      setMembers([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, isAuthorized, isAdmin, isManager, uid, userEmail]);

  const attendanceMap = useMemo(() => {
    const m = new Map<string, AttendanceRecord>();
    for (const r of attendance) m.set(`${r.date}_${r.employeeId}`, r);
    return m;
  }, [attendance]);

  const payrollRecordsMap = useMemo(() => {
    const m = new Map<string, PayrollRecord>();
    for (const r of payrollRecords) m.set(`${r.cycleMonth}_${r.employeeId}`, r);
    return m;
  }, [payrollRecords]);

  const holidaysMap = useMemo(() => {
    const m = new Map<string, Holiday>();
    for (const h of holidays) m.set(h.date, h);
    return m;
  }, [holidays]);

  /* ---------- Mutations ---------- */
  const saveSettings = useCallback(
    async (next: Omit<CompanySettings, 'updatedAt' | 'updatedBy'>) => {
      if (!uid) return;
      const payload: Record<string, unknown> = {
        companyName: next.companyName.trim().slice(0, 120) || 'iBionic HR',
        address: next.address.trim().slice(0, 400),
        signatory: next.signatory.trim().slice(0, 120),
        cycleStartDay: Math.min(28, Math.max(1, Math.floor(Number(next.cycleStartDay) || 5))),
        welcomeTemplate: next.welcomeTemplate.slice(0, 4000),
        offerTemplate: next.offerTemplate.slice(0, 4000),
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      };
      if (next.logoDataUrl && next.logoDataUrl.length <= 120000) {
        payload.logoDataUrl = next.logoDataUrl;
        payload.logoWidth = Math.min(2000, Math.max(0, Number(next.logoWidth) || 0));
        payload.logoHeight = Math.min(2000, Math.max(0, Number(next.logoHeight) || 0));
      }
      try {
        await setDoc(doc(db, 'settings', 'company'), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/company');
      }
    },
    [uid]
  );

  const saveRoleConfig = useCallback(
    async (roleId: string, name: string, allowedTabs: TabId[]) => {
      if (!uid) return;
      const cleanId = sanitizeIdSegment(roleId.toLowerCase());
      try {
        await setDoc(doc(db, 'roleConfigs', cleanId), {
          name: name.trim().slice(0, 40),
          allowedTabs: allowedTabs.slice(0, 18),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `roleConfigs/${cleanId}`);
      }
    },
    [uid]
  );

  const deleteRoleConfig = useCallback(async (roleId: string) => {
    try {
      await deleteDoc(doc(db, 'roleConfigs', roleId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `roleConfigs/${roleId}`);
    }
  }, []);

  const saveMember = useCallback(
    async (
      member: {
        email: string;
        displayName: string;
        role: string;
        employeeId?: string;
        authUid?: string;
        active: boolean;
      },
      isExisting: boolean
    ) => {
      if (!uid) return;
      const emailKey = member.email.trim().toLowerCase();
      try {
        if (isExisting) {
          const updatePayload: Record<string, unknown> = {
            displayName: member.displayName.trim().slice(0, 120),
            role: member.role.trim().slice(0, 40),
            employeeId: (member.employeeId || '').slice(0, 64),
            active: Boolean(member.active),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          };
          if (member.authUid) {
            updatePayload.authUid = member.authUid.slice(0, 128);
          }
          await updateDoc(doc(db, 'members', emailKey), updatePayload);
        } else {
          const createPayload: Record<string, unknown> = {
            email: emailKey,
            displayName: member.displayName.trim().slice(0, 120),
            role: member.role.trim().slice(0, 40),
            employeeId: (member.employeeId || '').slice(0, 64),
            active: Boolean(member.active),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          };
          if (member.authUid) {
            createPayload.authUid = member.authUid.slice(0, 128);
          }
          await setDoc(doc(db, 'members', emailKey), createPayload);
        }
      } catch (err) {
        handleFirestoreError(
          err,
          isExisting ? OperationType.UPDATE : OperationType.CREATE,
          `members/${emailKey}`
        );
      }
    },
    [uid]
  );

  const deleteMember = useCallback(async (email: string) => {
    const emailKey = email.trim().toLowerCase();
    try {
      await deleteDoc(doc(db, 'members', emailKey));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `members/${emailKey}`);
    }
  }, []);

  const saveEmployee = useCallback(
    async (
      emp: Omit<Employee, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      existingId?: string
    ): Promise<string> => {
      if (!uid) return '';
      const id = existingId || `emp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const cleanEmail = emp.email.trim().toLowerCase();
      const base = {
        code: emp.code.trim().replace(/[^A-Za-z0-9\-_]/g, '').slice(0, 32) || 'IBI-EMP-001',
        name: emp.name.trim().slice(0, 120),
        role: emp.role.trim().slice(0, 80) || '-',
        dept: emp.dept.trim().slice(0, 80) || 'General',
        email: cleanEmail.slice(0, 160),
        phone: (emp.phone || '').trim().slice(0, 30),
        salary: Math.min(100_000_000, Math.max(0, Number(emp.salary) || 0)),
        workStart: (emp.workStart || '').slice(0, 10),
        workEnd: (emp.workEnd || '').slice(0, 10),
        weekOffLimit: Math.min(10, Math.max(0, Math.floor(Number(emp.weekOffLimit) || 0))),
        attendanceEnabled: Boolean(emp.attendanceEnabled),
        joiningDate: (emp.joiningDate || '').slice(0, 10),
        status: emp.status || 'Active',
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          await updateDoc(doc(db, 'employees', id), base);
        } else {
          await setDoc(doc(db, 'employees', id), {
            ...base,
            createdAt: serverTimestamp(),
            createdBy: uid,
          });
        }
        return id;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `employees/${id}`
        );
      }
    },
    [uid]
  );

  const deleteEmployee = useCallback(async (empId: string, cascade: boolean) => {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'employees', empId));
      if (cascade) {
        const colNames = ['attendance', 'leaves', 'expenses', 'payrollRecords'];
        for (const colName of colNames) {
          const snap = await getDocs(
            query(collection(db, colName), where('employeeId', '==', empId), limit(400))
          );
          snap.docs.forEach((d) => batch.delete(d.ref));
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `employees/${empId}`);
    }
  }, []);

  const saveAttendance = useCallback(
    async (input: {
      date: string;
      employee: Employee;
      status: AttendanceStatus;
      inTime?: string;
      outTime?: string;
      permFrom?: string;
      permTo?: string;
      notes?: string;
      locked?: boolean;
      isUpdate?: boolean;
      isStaffSelfUpdate?: boolean;
    }) => {
      if (!uid) return;
      const attId = `${input.date}_${input.employee.id}`;
      const isTimed =
        input.status === 'Present' ||
        input.status === 'Permission' ||
        input.status === 'Half day';
      const stats = isTimed
        ? calcShiftStats(
            input.inTime,
            input.outTime,
            input.permFrom,
            input.permTo,
            input.employee.workStart,
            input.employee.workEnd
          )
        : { workedMinutes: 0, lateMinutes: 0, overtimeMinutes: 0 };

      try {
        if (input.isUpdate && input.isStaffSelfUpdate) {
          await updateDoc(doc(db, 'attendance', attId), {
            outTime: (input.outTime || '').slice(0, 10),
            permFrom: (input.permFrom || '').slice(0, 10),
            permTo: (input.permTo || '').slice(0, 10),
            workedMinutes: stats.workedMinutes,
            overtimeMinutes: stats.overtimeMinutes,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        } else if (input.isUpdate) {
          await updateDoc(doc(db, 'attendance', attId), {
            status: input.status,
            inTime: isTimed ? (input.inTime || '').slice(0, 10) : '',
            outTime: isTimed ? (input.outTime || '').slice(0, 10) : '',
            permFrom: isTimed ? (input.permFrom || '').slice(0, 10) : '',
            permTo: isTimed ? (input.permTo || '').slice(0, 10) : '',
            notes: (input.notes || '').slice(0, 300),
            workedMinutes: stats.workedMinutes,
            lateMinutes: stats.lateMinutes,
            overtimeMinutes: stats.overtimeMinutes,
            locked: input.locked ?? true,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        } else {
          await setDoc(doc(db, 'attendance', attId), {
            date: input.date,
            cycleMonth: getCycleMonthForDate(input.date, settings.cycleStartDay),
            employeeId: input.employee.id,
            employeeEmail: input.employee.email.trim().toLowerCase(),
            employeeName: input.employee.name,
            employeeCode: input.employee.code,
            dept: input.employee.dept,
            status: input.status,
            inTime: isTimed ? (input.inTime || '').slice(0, 10) : '',
            outTime: isTimed ? (input.outTime || '').slice(0, 10) : '',
            permFrom: isTimed ? (input.permFrom || '').slice(0, 10) : '',
            permTo: isTimed ? (input.permTo || '').slice(0, 10) : '',
            notes: (input.notes || '').slice(0, 300),
            workedMinutes: stats.workedMinutes,
            lateMinutes: stats.lateMinutes,
            overtimeMinutes: stats.overtimeMinutes,
            locked: input.locked ?? true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          input.isUpdate ? OperationType.UPDATE : OperationType.CREATE,
          `attendance/${attId}`
        );
      }
    },
    [uid, settings.cycleStartDay]
  );

  const deleteAttendance = useCallback(async (attId: string) => {
    try {
      await deleteDoc(doc(db, 'attendance', attId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `attendance/${attId}`);
    }
  }, []);

  const saveLeave = useCallback(
    async (
      input: {
        employee: Employee;
        type: LeaveRequest['type'];
        fromDate: string;
        toDate: string;
        reason?: string;
        status?: LeaveStatus;
      },
      existingId?: string
    ) => {
      if (!uid) return;
      const id = existingId || `lv_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const days = calcDaysInclusive(input.fromDate, input.toDate);
      try {
        if (existingId) {
          await updateDoc(doc(db, 'leaves', id), {
            type: input.type,
            fromDate: input.fromDate,
            toDate: input.toDate,
            days,
            reason: (input.reason || '').slice(0, 400),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        } else {
          await setDoc(doc(db, 'leaves', id), {
            employeeId: input.employee.id,
            employeeEmail: input.employee.email.trim().toLowerCase(),
            employeeName: input.employee.name,
            dept: input.employee.dept,
            type: input.type,
            fromDate: input.fromDate,
            toDate: input.toDate,
            days,
            reason: (input.reason || '').slice(0, 400),
            status: input.status || 'Pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `leaves/${id}`
        );
      }
    },
    [uid]
  );

  const setLeaveStatus = useCallback(
    async (leave: LeaveRequest, status: LeaveStatus) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'leaves', leave.id), {
          status,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `leaves/${leave.id}`);
      }
    },
    [uid]
  );

  const deleteLeave = useCallback(async (leaveId: string) => {
    try {
      await deleteDoc(doc(db, 'leaves', leaveId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `leaves/${leaveId}`);
    }
  }, []);

  const saveExpense = useCallback(
    async (
      input: {
        employee: Employee;
        type: ExpenseEntry['type'];
        note?: string;
        amount: number;
        date: string;
      },
      existingId?: string
    ) => {
      if (!uid) return;
      const id = existingId || `exp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const cycleMonth = getCycleMonthForDate(input.date, settings.cycleStartDay);
      try {
        if (existingId) {
          await updateDoc(doc(db, 'expenses', id), {
            type: input.type,
            note: (input.note || '').trim().slice(0, 240),
            amount: Math.min(100_000_000, Math.max(0.01, Number(input.amount) || 0.01)),
            date: input.date,
            cycleMonth,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        } else {
          await setDoc(doc(db, 'expenses', id), {
            employeeId: input.employee.id,
            employeeEmail: input.employee.email.trim().toLowerCase(),
            employeeName: input.employee.name,
            dept: input.employee.dept,
            type: input.type,
            note: (input.note || '').trim().slice(0, 240),
            amount: Math.min(100_000_000, Math.max(0.01, Number(input.amount) || 0.01)),
            date: input.date,
            cycleMonth,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `expenses/${id}`
        );
      }
    },
    [uid, settings.cycleStartDay]
  );

  const deleteExpense = useCallback(async (expId: string) => {
    try {
      await deleteDoc(doc(db, 'expenses', expId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `expenses/${expId}`);
    }
  }, []);

  const savePayrollStatus = useCallback(
    async (input: {
      cycleMonth: string;
      employee: Employee;
      status: PaymentStatus;
      paidDate?: string;
      paymentMode?: PaymentMode;
      reference?: string;
    }) => {
      if (!uid) return;
      const payId = `${input.cycleMonth}_${input.employee.id}`;
      const existing = payrollRecordsMap.get(payId);
      const payload = {
        cycleMonth: input.cycleMonth,
        employeeId: input.employee.id,
        employeeEmail: input.employee.email.trim().toLowerCase(),
        status: input.status,
        paidDate: input.status === 'Paid' ? input.paidDate || getLocalToday() : '',
        paymentMode: input.status === 'Paid' ? input.paymentMode || '' : '',
        reference: input.status === 'Paid' ? (input.reference || '').trim().slice(0, 120) : '',
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      };
      try {
        if (existing) {
          await updateDoc(doc(db, 'payrollRecords', payId), {
            status: payload.status,
            paidDate: payload.paidDate,
            paymentMode: payload.paymentMode,
            reference: payload.reference,
            updatedAt: payload.updatedAt,
            updatedBy: payload.updatedBy,
          });
        } else {
          await setDoc(doc(db, 'payrollRecords', payId), payload);
        }
      } catch (err) {
        handleFirestoreError(
          err,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `payrollRecords/${payId}`
        );
      }
    },
    [uid, payrollRecordsMap]
  );

  const saveCandidate = useCallback(
    async (
      input: Omit<Candidate, 'id' | 'createdAt' | 'updatedAt' | 'updatedBy'>,
      existingId?: string
    ): Promise<string> => {
      if (!uid) return '';
      const id = existingId || `cand_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const base = {
        name: input.name.trim().slice(0, 120),
        pos: input.pos.trim().slice(0, 80) || '-',
        dept: (input.dept || '').trim().slice(0, 80),
        email: (input.email || '').trim().toLowerCase().slice(0, 160),
        phone: (input.phone || '').trim().slice(0, 30),
        expectedSalary: Math.min(100_000_000, Math.max(0, Number(input.expectedSalary) || 0)),
        stage: (input.stage || 'Applied') as CandidateStage,
        notes: (input.notes || '').trim().slice(0, 400),
        hiredEmployeeId: (input.hiredEmployeeId || '').slice(0, 64),
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      };
      try {
        if (existingId) {
          await updateDoc(doc(db, 'candidates', id), base);
        } else {
          await setDoc(doc(db, 'candidates', id), {
            ...base,
            createdAt: serverTimestamp(),
          });
        }
        return id;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `candidates/${id}`
        );
      }
    },
    [uid]
  );

  const deleteCandidate = useCallback(async (candId: string) => {
    try {
      await deleteDoc(doc(db, 'candidates', candId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `candidates/${candId}`);
    }
  }, []);

  const saveHoliday = useCallback(
    async (
      input: { date: string; name: string; type: Holiday['type'] },
      existingId?: string
    ) => {
      if (!uid) return;
      const id = existingId || `hol_${input.date}`;
      try {
        if (existingId) {
          await updateDoc(doc(db, 'holidays', id), {
            date: input.date,
            name: input.name.trim().slice(0, 120),
            type: input.type,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        } else {
          await setDoc(doc(db, 'holidays', id), {
            date: input.date,
            name: input.name.trim().slice(0, 120),
            type: input.type,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `holidays/${id}`
        );
      }
    },
    [uid]
  );

  const deleteHoliday = useCallback(async (holidayId: string) => {
    try {
      await deleteDoc(doc(db, 'holidays', holidayId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `holidays/${holidayId}`);
    }
  }, []);

  const submitRegularization = useCallback(
    async (input: {
      employee: Employee;
      date: string;
      requestedStatus: Exclude<AttendanceStatus, 'Public Holiday'>;
      inTime?: string;
      outTime?: string;
      permFrom?: string;
      permTo?: string;
      reason: string;
    }) => {
      if (!uid) return;
      const id = `reg_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const isTimed =
        input.requestedStatus === 'Present' ||
        input.requestedStatus === 'Permission' ||
        input.requestedStatus === 'Half day';
      try {
        await setDoc(doc(db, 'regularizations', id), {
          employeeId: input.employee.id,
          employeeEmail: input.employee.email.trim().toLowerCase(),
          employeeName: input.employee.name.slice(0, 120),
          employeeCode: input.employee.code.slice(0, 32),
          dept: input.employee.dept.slice(0, 80),
          date: input.date,
          requestedStatus: input.requestedStatus,
          inTime: isTimed ? (input.inTime || '').slice(0, 10) : '',
          outTime: isTimed ? (input.outTime || '').slice(0, 10) : '',
          permFrom: isTimed ? (input.permFrom || '').slice(0, 10) : '',
          permTo: isTimed ? (input.permTo || '').slice(0, 10) : '',
          reason: input.reason.trim().slice(0, 400),
          status: 'Pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `regularizations/${id}`);
      }
    },
    [uid]
  );

  const reviewRegularization = useCallback(
    async (input: {
      reg: AttendanceRegularization;
      decision: Exclude<RegularizationStatus, 'Pending'>;
      reviewerNote?: string;
    }) => {
      if (!uid) return;
      const { reg, decision, reviewerNote } = input;
      const cleanNote = (reviewerNote || '').trim().slice(0, 300);
      try {
        if (decision === 'Rejected') {
          await updateDoc(doc(db, 'regularizations', reg.id), {
            status: 'Rejected',
            reviewerNote: cleanNote,
            reviewedBy: uid,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
          return;
        }

        // Approve atomically: update regularization + create/update attendance record
        const batch = writeBatch(db);
        batch.update(doc(db, 'regularizations', reg.id), {
          status: 'Approved',
          reviewerNote: cleanNote,
          reviewedBy: uid,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });

        const attId = `${reg.date}_${reg.employeeId}`;
        const existingAtt = attendanceMap.get(attId);
        const emp = employees.find((e) => e.id === reg.employeeId);
        const isTimed =
          reg.requestedStatus === 'Present' ||
          reg.requestedStatus === 'Permission' ||
          reg.requestedStatus === 'Half day';
        const stats = isTimed
          ? calcShiftStats(
              reg.inTime,
              reg.outTime,
              reg.permFrom,
              reg.permTo,
              emp?.workStart,
              emp?.workEnd
            )
          : { workedMinutes: 0, lateMinutes: 0, overtimeMinutes: 0 };
        const mergedNotes = `[Regularized] ${reg.reason}`.slice(0, 300);

        if (existingAtt) {
          batch.update(doc(db, 'attendance', attId), {
            status: reg.requestedStatus,
            inTime: isTimed ? (reg.inTime || '').slice(0, 10) : '',
            outTime: isTimed ? (reg.outTime || '').slice(0, 10) : '',
            permFrom: isTimed ? (reg.permFrom || '').slice(0, 10) : '',
            permTo: isTimed ? (reg.permTo || '').slice(0, 10) : '',
            notes: mergedNotes,
            workedMinutes: stats.workedMinutes,
            lateMinutes: stats.lateMinutes,
            overtimeMinutes: stats.overtimeMinutes,
            locked: true,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        } else {
          batch.set(doc(db, 'attendance', attId), {
            date: reg.date,
            cycleMonth: getCycleMonthForDate(reg.date, settings.cycleStartDay),
            employeeId: reg.employeeId,
            employeeEmail: reg.employeeEmail,
            employeeName: reg.employeeName,
            employeeCode: reg.employeeCode,
            dept: reg.dept,
            status: reg.requestedStatus,
            inTime: isTimed ? (reg.inTime || '').slice(0, 10) : '',
            outTime: isTimed ? (reg.outTime || '').slice(0, 10) : '',
            permFrom: isTimed ? (reg.permFrom || '').slice(0, 10) : '',
            permTo: isTimed ? (reg.permTo || '').slice(0, 10) : '',
            notes: mergedNotes,
            workedMinutes: stats.workedMinutes,
            lateMinutes: stats.lateMinutes,
            overtimeMinutes: stats.overtimeMinutes,
            locked: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `regularizations/${reg.id}`);
      }
    },
    [uid, attendanceMap, employees, settings.cycleStartDay]
  );

  const deleteRegularization = useCallback(async (regId: string) => {
    try {
      await deleteDoc(doc(db, 'regularizations', regId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `regularizations/${regId}`);
    }
  }, []);

  const formatLocalTimestamp = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  };

  const assignTask = useCallback(
    async (input: {
      employee: Employee;
      title: string;
      description: string;
      priority: TaskPriority;
      dueDate: string;
    }): Promise<string> => {
      if (!uid) return '';
      const id = `tsk_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      try {
        await setDoc(doc(db, 'tasks', id), {
          title: input.title.trim().slice(0, 120),
          description: input.description.trim().slice(0, 1000),
          priority: input.priority,
          dueDate: input.dueDate,
          employeeId: input.employee.id,
          employeeEmail: input.employee.email.trim().toLowerCase().slice(0, 160),
          employeeName: input.employee.name.slice(0, 120),
          employeeCode: input.employee.code.slice(0, 32),
          dept: input.employee.dept.slice(0, 80),
          assignedByUid: uid,
          assignedByName: (user?.displayName || userEmail || 'Admin').slice(0, 120),
          status: 'Pending',
          readyForReport: false,
          photoCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tasks/${id}`);
      }
    },
    [uid, user?.displayName, userEmail]
  );

  const startTask = useCallback(
    async (task: TaskRecord) => {
      if (!uid || task.status !== 'Pending') return;
      try {
        await updateDoc(doc(db, 'tasks', task.id), {
          status: 'In Progress',
          startedAt: formatLocalTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        console.warn('startTask failed', {
          taskId: task.id,
          status: task.status,
          readyForReport: task.readyForReport,
          employeeEmailMatch: (task.employeeEmail || '').toLowerCase() === userEmail,
          isManager,
        });
        handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
      }
    },
    [uid, userEmail, isManager]
  );

  const markTaskReadyForReport = useCallback(
    async (task: TaskRecord) => {
      if (!uid || task.status !== 'In Progress' || task.readyForReport) return;
      try {
        await updateDoc(doc(db, 'tasks', task.id), {
          readyForReport: true,
          completedAt: formatLocalTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        console.warn('markTaskReadyForReport failed', {
          taskId: task.id,
          status: task.status,
          readyForReport: task.readyForReport,
          employeeEmailMatch: (task.employeeEmail || '').toLowerCase() === userEmail,
          isManager,
        });
        handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
      }
    },
    [uid, userEmail, isManager]
  );

  const loadTaskPhotos = useCallback(async (taskId: string): Promise<TaskPhoto[]> => {
    try {
      const snap = await getDocs(collection(db, 'tasks', taskId, 'photos'));
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskPhoto, 'id'>) }))
        .sort((a, b) => a.index - b.index);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `tasks/${taskId}/photos`);
    }
  }, []);

  const submitTaskReport = useCallback(
    async (input: {
      task: TaskRecord;
      reportNote: string;
      photos: Array<{ name: string; dataUrl: string }>;
    }) => {
      if (!uid) return;
      const { task, reportNote } = input;
      const trimmedPhotos = input.photos.slice(0, 10);
      try {
        // Save photos p0..p{n-1} and remove any stale slots before flipping task status
        const existingSnap = await getDocs(collection(db, 'tasks', task.id, 'photos'));
        const existingIds = new Set(existingSnap.docs.map((d) => d.id));
        const keptIds = new Set<string>();

        for (let i = 0; i < trimmedPhotos.length; i += 1) {
          const photoId = `p${i}`;
          keptIds.add(photoId);
          await setDoc(doc(db, 'tasks', task.id, 'photos', photoId), {
            index: i,
            name: (trimmedPhotos[i].name || `photo_${i + 1}.jpg`).slice(0, 120),
            dataUrl: trimmedPhotos[i].dataUrl,
            uploadedBy: uid,
            createdAt: serverTimestamp(),
          });
        }

        const cleanupBatch = writeBatch(db);
        let hasCleanup = false;
        existingIds.forEach((oldId) => {
          if (!keptIds.has(oldId)) {
            cleanupBatch.delete(doc(db, 'tasks', task.id, 'photos', oldId));
            hasCleanup = true;
          }
        });
        if (hasCleanup) {
          await cleanupBatch.commit();
        }

        await updateDoc(doc(db, 'tasks', task.id), {
          status: 'Waiting for Review',
          reportNote: reportNote.trim().slice(0, 1000),
          photoCount: trimmedPhotos.length,
          submittedAt: formatLocalTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `tasks/${task.id}`);
      }
    },
    [uid]
  );

  const reviewTaskReport = useCallback(
    async (input: {
      task: TaskRecord;
      decision: 'Approved' | 'Rejected';
      reviewerNote?: string;
    }) => {
      if (!uid || input.task.status !== 'Waiting for Review') return;
      const { task, decision, reviewerNote } = input;
      const cleanNote = (reviewerNote || '').trim().slice(0, 400);
      try {
        await updateDoc(doc(db, 'tasks', task.id), {
          status: decision === 'Approved' ? 'Completed' : 'In Progress',
          readyForReport: decision === 'Rejected',
          reviewerNote: cleanNote,
          reviewedBy: (user?.displayName || userEmail || uid).slice(0, 128),
          reviewedAt: formatLocalTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        console.warn('reviewTaskReport failed', {
          taskId: task.id,
          status: task.status,
          decision,
          isManager,
        });
        handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
      }
    },
    [uid, user?.displayName, userEmail, isManager]
  );

  const deleteTask = useCallback(async (taskId: string) => {
    try {
      const photoSnap = await getDocs(collection(db, 'tasks', taskId, 'photos'));
      const batch = writeBatch(db);
      photoSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'tasks', taskId));
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
    }
  }, []);

  const seedSampleData = useCallback(async () => {
    if (!uid || !isAdmin) return;
    const today = getLocalToday();
    const cycleMonth = getCycleMonthForDate(today, settings.cycleStartDay);
    const batch = writeBatch(db);

    const sampleEmployees: Array<Omit<Employee, 'createdAt' | 'updatedAt' | 'createdBy'>> = [
      {
        id: 'emp_sample_001',
        code: 'IBI-EMP-001',
        name: 'Priya Raman',
        role: 'Senior Designer',
        dept: 'Product',
        email: 'priya@example.com',
        phone: '+91 98401 11223',
        salary: 42000,
        workStart: '09:30',
        workEnd: '18:30',
        weekOffLimit: 4,
        attendanceEnabled: true,
        joiningDate: '2025-04-01',
        status: 'Active',
      },
      {
        id: 'emp_sample_002',
        code: 'IBI-EMP-002',
        name: 'Karthik S',
        role: 'Software Developer',
        dept: 'Engineering',
        email: 'karthik@example.com',
        phone: '+91 98401 33445',
        salary: 55000,
        workStart: '09:30',
        workEnd: '18:30',
        weekOffLimit: 4,
        attendanceEnabled: true,
        joiningDate: '2025-06-15',
        status: 'Active',
      },
      {
        id: 'emp_sample_003',
        code: 'IBI-EMP-003',
        name: 'Anitha Devi',
        role: 'Accountant',
        dept: 'Accountant',
        email: 'anitha@example.com',
        phone: '+91 98401 55667',
        salary: 38000,
        workStart: '10:00',
        workEnd: '18:00',
        weekOffLimit: 0,
        attendanceEnabled: true,
        joiningDate: '2024-11-01',
        status: 'Active',
      },
    ];

    for (const e of sampleEmployees) {
      batch.set(doc(db, 'employees', e.id), {
        code: e.code,
        name: e.name,
        role: e.role,
        dept: e.dept,
        email: e.email,
        phone: e.phone,
        salary: e.salary,
        workStart: e.workStart,
        workEnd: e.workEnd,
        weekOffLimit: e.weekOffLimit,
        attendanceEnabled: e.attendanceEnabled,
        joiningDate: e.joiningDate,
        status: e.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: uid,
      });
    }

    batch.set(doc(db, 'attendance', `${today}_emp_sample_001`), {
      date: today,
      cycleMonth,
      employeeId: 'emp_sample_001',
      employeeEmail: 'priya@example.com',
      employeeName: 'Priya Raman',
      employeeCode: 'IBI-EMP-001',
      dept: 'Product',
      status: 'Present',
      inTime: '09:28',
      outTime: '',
      permFrom: '',
      permTo: '',
      notes: '',
      workedMinutes: 0,
      lateMinutes: 0,
      overtimeMinutes: 0,
      locked: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });

    batch.set(doc(db, 'expenses', 'exp_sample_001'), {
      employeeId: 'emp_sample_002',
      employeeEmail: 'karthik@example.com',
      employeeName: 'Karthik S',
      dept: 'Engineering',
      type: 'Advance',
      note: 'Mid-month advance',
      amount: 5000,
      date: today,
      cycleMonth,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });

    batch.set(doc(db, 'leaves', 'lv_sample_001'), {
      employeeId: 'emp_sample_002',
      employeeEmail: 'karthik@example.com',
      employeeName: 'Karthik S',
      dept: 'Engineering',
      type: 'Week off',
      fromDate: today,
      toDate: today,
      days: 1,
      reason: 'Personal errand',
      status: 'Pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });

    batch.set(doc(db, 'holidays', 'hol_2027-01-01'), {
      date: '2027-01-01',
      name: "New Year's Day",
      type: 'Public Holiday',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed');
    }
  }, [uid, isAdmin, settings.cycleStartDay]);

  const exportBackupPayload = useCallback((): HrBackupPayload => {
    const { updatedAt: _u1, updatedBy: _b1, ...cleanSettings } = settings;
    void _u1;
    void _b1;
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      settings: cleanSettings,
      roleConfigs: roleConfigs.map((r) => ({ id: r.id, name: r.name, allowedTabs: r.allowedTabs })),
      members: members.map(({ createdAt: _c, updatedAt: _u, updatedBy: _b, ...m }) => {
        void _c; void _u; void _b; return m;
      }),
      employees: employees.map(({ createdAt: _c, updatedAt: _u, createdBy: _b, ...e }) => {
        void _c; void _u; void _b; return e;
      }),
      attendance: attendance.map(({ createdAt: _c, updatedAt: _u, updatedBy: _b, ...a }) => {
        void _c; void _u; void _b; return a;
      }),
      leaves: leaves.map(({ createdAt: _c, updatedAt: _u, updatedBy: _b, ...l }) => {
        void _c; void _u; void _b; return l;
      }),
      expenses: expenses.map(({ createdAt: _c, updatedAt: _u, updatedBy: _b, ...x }) => {
        void _c; void _u; void _b; return x;
      }),
      payrollRecords: payrollRecords.map(({ updatedAt: _u, updatedBy: _b, ...p }) => {
        void _u; void _b; return p;
      }),
      candidates: candidates.map(({ createdAt: _c, updatedAt: _u, updatedBy: _b, ...c }) => {
        void _c; void _u; void _b; return c;
      }),
      holidays: holidays.map(({ createdAt: _c, updatedAt: _u, updatedBy: _b, ...h }) => {
        void _c; void _u; void _b; return h;
      }),
    };
  }, [
    settings,
    roleConfigs,
    members,
    employees,
    attendance,
    leaves,
    expenses,
    payrollRecords,
    candidates,
    holidays,
  ]);

  const restoreBackupPayload = useCallback(
    async (payload: HrBackupPayload, options?: { replaceAll?: boolean }) => {
      if (!uid || !isAdmin) return;
      const replaceAll = Boolean(options?.replaceAll);

      const commitOps = async (ops: Array<(b: ReturnType<typeof writeBatch>) => void>) => {
        for (let i = 0; i < ops.length; i += 400) {
          const b = writeBatch(db);
          for (const op of ops.slice(i, i + 400)) {
            op(b);
          }
          await b.commit();
        }
      };

      try {
        // 1. Optional full wipe of HR data collections (preserves /members and /roleConfigs so logins stay intact!)
        if (replaceAll) {
          const wipeCols = [
            'regularizations',
            'attendance',
            'leaves',
            'expenses',
            'payrollRecords',
            'candidates',
            'holidays',
            'employees',
          ];
          for (const colName of wipeCols) {
            while (true) {
              const snap = await getDocs(query(collection(db, colName), limit(400)));
              if (snap.empty) break;
              const b = writeBatch(db);
              snap.docs.forEach((d) => b.delete(d.ref));
              await b.commit();
              if (snap.size < 400) break;
            }
          }
        }

        // 2. Commit settings, employees, and holidays first so dependent parent checks always pass
        const parentOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];

        if (payload.settings) {
          parentOps.push((b) => {
            const s = payload.settings;
            const docData: Record<string, unknown> = {
              companyName: (s.companyName || 'iBionic HR').slice(0, 120),
              address: (s.address || '').slice(0, 400),
              signatory: (s.signatory || '').slice(0, 120),
              cycleStartDay: Math.min(28, Math.max(1, Number(s.cycleStartDay) || 5)),
              welcomeTemplate: (s.welcomeTemplate || DEFAULT_SETTINGS.welcomeTemplate).slice(0, 4000),
              offerTemplate: (s.offerTemplate || DEFAULT_SETTINGS.offerTemplate).slice(0, 4000),
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            };
            if (s.logoDataUrl && s.logoDataUrl.length <= 120000) {
              docData.logoDataUrl = s.logoDataUrl;
              docData.logoWidth = s.logoWidth || 0;
              docData.logoHeight = s.logoHeight || 0;
            }
            b.set(doc(db, 'settings', 'company'), docData);
          });
        }

        for (const e of payload.employees || []) {
          const eid = sanitizeIdSegment(String(e.id));
          parentOps.push((b) => {
            b.set(doc(db, 'employees', eid), {
              code: String(e.code || 'IBI-EMP-001').replace(/[^A-Za-z0-9\-_]/g, '').slice(0, 32),
              name: String(e.name || 'Unnamed').slice(0, 120),
              role: String(e.role || '-').slice(0, 80),
              dept: String(e.dept || 'General').slice(0, 80),
              email: String(e.email || '').trim().toLowerCase().slice(0, 160),
              phone: String(e.phone || '').slice(0, 30),
              salary: Math.max(0, Number(e.salary) || 0),
              workStart: String(e.workStart || '').slice(0, 10),
              workEnd: String(e.workEnd || '').slice(0, 10),
              weekOffLimit: Math.min(10, Math.max(0, Number(e.weekOffLimit) || 0)),
              attendanceEnabled: e.attendanceEnabled !== false,
              joiningDate: String(e.joiningDate || '').slice(0, 10),
              status: e.status === 'Inactive' ? 'Inactive' : 'Active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: uid,
            });
          });
        }

        for (const h of payload.holidays || []) {
          const hid = sanitizeIdSegment(String(h.id || `hol_${h.date}`));
          parentOps.push((b) => {
            b.set(doc(db, 'holidays', hid), {
              date: h.date,
              name: String(h.name || 'Holiday').slice(0, 120),
              type: h.type === 'Company Holiday' ? 'Company Holiday' : 'Public Holiday',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          });
        }

        await commitOps(parentOps);

        // 3. Commit dependent collections after employees exist
        const childOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];

        for (const a of payload.attendance || []) {
          const aid = sanitizeIdSegment(`${a.date}_${a.employeeId}`);
          childOps.push((b) => {
            b.set(doc(db, 'attendance', aid), {
              date: a.date,
              cycleMonth: a.cycleMonth || getCycleMonthForDate(a.date, payload.settings?.cycleStartDay || 5),
              employeeId: sanitizeIdSegment(String(a.employeeId)),
              employeeEmail: String(a.employeeEmail || '').trim().toLowerCase().slice(0, 160),
              employeeName: String(a.employeeName || '').slice(0, 120),
              employeeCode: String(a.employeeCode || '').slice(0, 32),
              dept: String(a.dept || 'General').slice(0, 80),
              status: a.status,
              inTime: String(a.inTime || '').slice(0, 10),
              outTime: String(a.outTime || '').slice(0, 10),
              permFrom: String(a.permFrom || '').slice(0, 10),
              permTo: String(a.permTo || '').slice(0, 10),
              notes: String(a.notes || '').slice(0, 300),
              workedMinutes: Math.min(1440, Math.max(0, Number(a.workedMinutes) || 0)),
              lateMinutes: Math.min(1440, Math.max(0, Number(a.lateMinutes) || 0)),
              overtimeMinutes: Math.min(1440, Math.max(0, Number(a.overtimeMinutes) || 0)),
              locked: Boolean(a.locked),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          });
        }

        for (const l of payload.leaves || []) {
          const lid = sanitizeIdSegment(String(l.id));
          childOps.push((b) => {
            b.set(doc(db, 'leaves', lid), {
              employeeId: sanitizeIdSegment(String(l.employeeId)),
              employeeEmail: String(l.employeeEmail || '').trim().toLowerCase().slice(0, 160),
              employeeName: String(l.employeeName || '').slice(0, 120),
              dept: String(l.dept || 'General').slice(0, 80),
              type: l.type,
              fromDate: l.fromDate,
              toDate: l.toDate,
              days: Math.max(1, Number(l.days) || calcDaysInclusive(l.fromDate, l.toDate)),
              reason: String(l.reason || '').slice(0, 400),
              status: l.status || 'Pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          });
        }

        for (const x of payload.expenses || []) {
          const xid = sanitizeIdSegment(String(x.id));
          childOps.push((b) => {
            b.set(doc(db, 'expenses', xid), {
              employeeId: sanitizeIdSegment(String(x.employeeId)),
              employeeEmail: String(x.employeeEmail || '').trim().toLowerCase().slice(0, 160),
              employeeName: String(x.employeeName || '').slice(0, 120),
              dept: String(x.dept || 'General').slice(0, 80),
              type: x.type,
              note: String(x.note || '').slice(0, 240),
              amount: Math.max(0.01, Number(x.amount) || 0.01),
              date: x.date,
              cycleMonth: x.cycleMonth || getCycleMonthForDate(x.date, payload.settings?.cycleStartDay || 5),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          });
        }

        for (const p of payload.payrollRecords || []) {
          const pid = sanitizeIdSegment(`${p.cycleMonth}_${p.employeeId}`);
          childOps.push((b) => {
            b.set(doc(db, 'payrollRecords', pid), {
              cycleMonth: p.cycleMonth,
              employeeId: sanitizeIdSegment(String(p.employeeId)),
              employeeEmail: String(p.employeeEmail || '').trim().toLowerCase().slice(0, 160),
              status: p.status === 'Paid' ? 'Paid' : 'Pending',
              paidDate: String(p.paidDate || '').slice(0, 10),
              paymentMode: p.paymentMode || '',
              reference: String(p.reference || '').slice(0, 120),
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          });
        }

        for (const c of payload.candidates || []) {
          const cid = sanitizeIdSegment(String(c.id));
          childOps.push((b) => {
            b.set(doc(db, 'candidates', cid), {
              name: String(c.name || '').slice(0, 120),
              pos: String(c.pos || '-').slice(0, 80),
              dept: String(c.dept || '').slice(0, 80),
              email: String(c.email || '').trim().toLowerCase().slice(0, 160),
              phone: String(c.phone || '').slice(0, 30),
              expectedSalary: Math.max(0, Number(c.expectedSalary) || 0),
              stage: c.stage || 'Applied',
              notes: String(c.notes || '').slice(0, 400),
              hiredEmployeeId: String(c.hiredEmployeeId || '').slice(0, 64),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          });
        }

        await commitOps(childOps);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'restoreBackup');
      }
    },
    [uid, isAdmin]
  );

  return (
    <HrDataContext.Provider
      value={{
        loading,
        settings,
        roleConfigs,
        members,
        employees,
        attendance,
        attendanceMap,
        leaves,
        expenses,
        payrollRecords,
        payrollRecordsMap,
        candidates,
        holidays,
        holidaysMap,
        regularizations,
        tasks,
        saveSettings,
        saveRoleConfig,
        deleteRoleConfig,
        saveMember,
        deleteMember,
        saveEmployee,
        deleteEmployee,
        saveAttendance,
        deleteAttendance,
        saveLeave,
        setLeaveStatus,
        deleteLeave,
        saveExpense,
        deleteExpense,
        savePayrollStatus,
        saveCandidate,
        deleteCandidate,
        saveHoliday,
        deleteHoliday,
        submitRegularization,
        reviewRegularization,
        deleteRegularization,
        assignTask,
        startTask,
        markTaskReadyForReport,
        submitTaskReport,
        reviewTaskReport,
        loadTaskPhotos,
        deleteTask,
        seedSampleData,
        exportBackupPayload,
        restoreBackupPayload,
      }}
    >
      {children}
    </HrDataContext.Provider>
  );
}

export function useHrData() {
  const ctx = useContext(HrDataContext);
  if (!ctx) throw new Error('useHrData must be used inside HrDataProvider');
  return ctx;
}
