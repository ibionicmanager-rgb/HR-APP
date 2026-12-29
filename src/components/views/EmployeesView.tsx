import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import { formatINR, formatShiftLabel, getLocalToday } from '../../lib/dates';
import {
  getNextEmployeeCode,
  isUnlimitedWeekOffDept,
  isValidEmail,
} from '../../lib/hrLogic';
import { Employee, EmployeeStatus } from '../../types/hr';
import {
  btnDangerGhostCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  ConfirmDialog,
  EmptyState,
  inputCls,
  labelCls,
  Modal,
  TableSkeleton,
  useToast,
} from '../UiPrimitives';

interface EmpFormState {
  code: string;
  name: string;
  role: string;
  dept: string;
  email: string;
  phone: string;
  salary: string;
  workStart: string;
  workEnd: string;
  weekOffLimit: string;
  attendanceEnabled: boolean;
  joiningDate: string;
  status: EmployeeStatus;
}

export function EmployeesView() {
  const { isAdmin } = useAuth();
  const { loading, employees, saveEmployee, deleteEmployee } = useHrData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | EmployeeStatus>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);

  const [form, setForm] = useState<EmpFormState>({
    code: '',
    name: '',
    role: '',
    dept: '',
    email: '',
    phone: '',
    salary: '',
    workStart: '09:30',
    workEnd: '18:30',
    weekOffLimit: '4',
    attendanceEnabled: true,
    joiningDate: getLocalToday(),
    status: 'Active',
  });

  const depts = useMemo(
    () => Array.from(new Set(employees.map((e) => e.dept).filter(Boolean))).sort(),
    [employees]
  );
  const roles = useMemo(
    () => Array.from(new Set(employees.map((e) => e.role).filter(Boolean))).sort(),
    [employees]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (deptFilter && e.dept !== deptFilter) return false;
      if (roleFilter && e.role !== roleFilter) return false;
      if (statusFilter !== 'All' && e.status !== statusFilter) return false;
      if (q) {
        return (
          e.name.toLowerCase().includes(q) ||
          e.code.toLowerCase().includes(q) ||
          e.email.toLowerCase().includes(q) ||
          e.dept.toLowerCase().includes(q) ||
          e.role.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, search, deptFilter, roleFilter, statusFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      code: getNextEmployeeCode(employees),
      name: '',
      role: '',
      dept: '',
      email: '',
      phone: '',
      salary: '',
      workStart: '09:30',
      workEnd: '18:30',
      weekOffLimit: '4',
      attendanceEnabled: true,
      joiningDate: getLocalToday(),
      status: 'Active',
    });
    setModalOpen(true);
  };

  const openEdit = (e: Employee) => {
    setEditing(e);
    setForm({
      code: e.code,
      name: e.name,
      role: e.role,
      dept: e.dept,
      email: e.email,
      phone: e.phone || '',
      salary: String(e.salary || 0),
      workStart: e.workStart || '',
      workEnd: e.workEnd || '',
      weekOffLimit: e.weekOffLimit ? String(e.weekOffLimit) : '',
      attendanceEnabled: e.attendanceEnabled !== false,
      joiningDate: e.joiningDate || '',
      status: e.status || 'Active',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form.name.trim()) {
      showToast('Full name is required.', 'warning');
      return;
    }
    const cleanCode = form.code.trim().toUpperCase();
    if (!cleanCode) {
      showToast('Employee ID is required.', 'warning');
      return;
    }
    const duplicateCode = employees.some(
      (e) => e.code.toUpperCase() === cleanCode && e.id !== editing?.id
    );
    if (duplicateCode) {
      showToast(`Employee ID ${cleanCode} already exists.`, 'warning');
      return;
    }
    if (form.email.trim() && !isValidEmail(form.email)) {
      showToast('Enter a valid email address.', 'warning');
      return;
    }
    const salaryNum = Number(form.salary || 0);
    if (salaryNum < 0 || Number.isNaN(salaryNum)) {
      showToast('Monthly salary must be 0 or greater.', 'warning');
      return;
    }

    setSaving(true);
    try {
      await saveEmployee(
        {
          code: cleanCode,
          name: form.name.trim(),
          role: form.role.trim() || '-',
          dept: form.dept.trim() || 'General',
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim(),
          salary: salaryNum,
          workStart: form.workStart,
          workEnd: form.workEnd,
          weekOffLimit: isUnlimitedWeekOffDept(form.dept)
            ? 0
            : Number(form.weekOffLimit || 0),
          attendanceEnabled: form.attendanceEnabled,
          joiningDate: form.joiningDate,
          status: form.status,
        },
        editing?.id
      );
      showToast(editing ? 'Employee updated.' : 'Employee added.', 'success');
      setModalOpen(false);
    } catch {
      showToast('Could not save employee record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAttendance = async (e: Employee) => {
    if (!isAdmin) return;
    try {
      await saveEmployee(
        {
          code: e.code,
          name: e.name,
          role: e.role,
          dept: e.dept,
          email: e.email,
          phone: e.phone || '',
          salary: e.salary,
          workStart: e.workStart || '',
          workEnd: e.workEnd || '',
          weekOffLimit: e.weekOffLimit,
          attendanceEnabled: !e.attendanceEnabled,
          joiningDate: e.joiningDate || '',
          status: e.status,
        },
        e.id
      );
      showToast(
        `Attendance turned ${!e.attendanceEnabled ? 'ON' : 'OFF'} for ${e.name}.`,
        'info'
      );
    } catch {
      showToast('Could not update attendance setting.', 'error');
    }
  };

  if (loading) return <TableSkeleton rows={6} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Employees
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {filtered.length} of {employees.length} shown
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={openAdd} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" /> Add employee
          </button>
        )}
      </div>

      {/* Filters */}
      <div className={`${cardCls} p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3`}>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ID, email..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className={inputCls}
        >
          <option value="">All departments</option>
          {depts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className={inputCls}
        >
          <option value="">All roles</option>
          {roles.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | EmployeeStatus)}
          className={inputCls}
        >
          <option value="All">All statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No employees match"
          description={
            employees.length === 0
              ? 'Add your first employee to build the staff directory.'
              : 'Try clearing your search or department filters.'
          }
          actionLabel={isAdmin && employees.length === 0 ? 'Add employee' : undefined}
          onAction={isAdmin && employees.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 whitespace-nowrap">Employee</th>
                  <th className="px-4 py-3 whitespace-nowrap">Role / Dept</th>
                  <th className="px-4 py-3 whitespace-nowrap">Shift & Week off</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Monthly salary</th>
                  <th className="px-4 py-3 whitespace-nowrap">Attendance</th>
                  {isAdmin && (
                    <th className="px-4 py-3 whitespace-nowrap text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map((emp) => {
                  const unlimited = isUnlimitedWeekOffDept(emp.dept);
                  return (
                    <tr
                      key={emp.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {emp.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {emp.code}
                          {emp.email ? ` · ${emp.email}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800 dark:text-slate-200">{emp.role}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {emp.dept} · {emp.status}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {formatShiftLabel(emp.workStart, emp.workEnd)}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {unlimited
                            ? 'Week off: Unlimited'
                            : emp.weekOffLimit
                            ? `Week off: ${emp.weekOffLimit}/cycle`
                            : 'Week off: Not set'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        ₹{formatINR(emp.salary)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => handleToggleAttendance(emp)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                              emp.attendanceEnabled
                                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {emp.attendanceEnabled ? 'ON' : 'OFF'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {emp.attendanceEnabled ? 'ON' : 'OFF'}
                          </span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(emp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(emp)}
                              className={btnDangerGhostCls}
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remove
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.code}` : 'Add employee'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className={labelCls}>Full name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Priya Raman"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Employee ID *</label>
              <input
                type="text"
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="IBI-EMP-001"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Role / Designation</label>
              <input
                list="role-suggestions"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                placeholder="e.g. Designer"
                className={inputCls}
              />
              <datalist id="role-suggestions">
                {roles.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelCls}>Department</label>
              <input
                list="dept-suggestions"
                value={form.dept}
                onChange={(e) => setForm({ ...form, dept: e.target.value })}
                placeholder="e.g. Engineering"
                className={inputCls}
              />
              <datalist id="dept-suggestions">
                {depts.map((d) => (
                  <option key={d} value={d} />
                ))}
                <option value="Admin" />
                <option value="Accountant" />
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Email address</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@company.com"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Phone</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98765 43210"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Monthly salary (₹)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={form.salary}
                onChange={(e) => setForm({ ...form, salary: e.target.value })}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Joining date</label>
              <input
                type="date"
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as EmployeeStatus })
                }
                className={inputCls}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Shift start</label>
              <input
                type="time"
                value={form.workStart}
                onChange={(e) => setForm({ ...form, workStart: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Shift end</label>
              <input
                type="time"
                value={form.workEnd}
                onChange={(e) => setForm({ ...form, workEnd: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Week-off limit / cycle</label>
              {isUnlimitedWeekOffDept(form.dept) ? (
                <div className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  Unlimited ({form.dept})
                </div>
              ) : (
                <select
                  value={form.weekOffLimit}
                  onChange={(e) => setForm({ ...form, weekOffLimit: e.target.value })}
                  className={inputCls}
                >
                  <option value="0">Not set</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} per cycle
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.attendanceEnabled}
              onChange={(e) =>
                setForm({ ...form, attendanceEnabled: e.target.checked })
              }
              className="w-4 h-4 rounded accent-blue-700"
            />
            <span>Enable daily attendance tracking</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className={btnSecondaryCls}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Add employee'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Safe Delete Dialog with cascade option */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget?.name || 'employee'}?`}
        description="This permanently removes the employee from the directory. Choose whether to also delete their linked attendance, leave, expense, and payroll status records."
        confirmLabel="Remove employee"
        destructive
        checkboxLabel="Also remove linked attendance, leave, expense, and payroll records"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async (cascade) => {
          if (!deleteTarget) return;
          try {
            await deleteEmployee(deleteTarget.id, cascade);
            showToast(`${deleteTarget.name} removed.`, 'info');
          } catch {
            showToast('Could not remove employee.', 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
