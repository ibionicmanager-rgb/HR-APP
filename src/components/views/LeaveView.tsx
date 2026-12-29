import React, { useEffect, useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import {
  calcDaysInclusive,
  expandDateRange,
  formatDDMMYYYY,
  getLocalToday,
} from '../../lib/dates';
import { countWeekOffsInCycle, getWeekOffLimit } from '../../lib/hrLogic';
import { LeaveRequest, LeaveStatus, LeaveType } from '../../types/hr';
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
  useToast,
} from '../UiPrimitives';

const LEAVE_TYPES: LeaveType[] = ['Week off', 'Absent', 'Casual', 'Sick'];

export function LeaveView() {
  const { isAdmin, isManager } = useAuth();
  const {
    settings,
    employees,
    leaves,
    attendanceMap,
    saveLeave,
    setLeaveStatus,
    saveAttendance,
    deleteLeave,
  } = useHrData();
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<'All' | LeaveStatus>('All');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LeaveRequest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LeaveRequest | null>(null);

  const [empId, setEmpId] = useState('');
  const [type, setType] = useState<LeaveType>('Week off');
  const [fromDate, setFromDate] = useState(getLocalToday());
  const [toDate, setToDate] = useState(getLocalToday());
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!empId && employees.length > 0) setEmpId(employees[0].id);
  }, [employees, empId]);

  const selectedEmp = employees.find((e) => e.id === empId) || null;
  const weekOffWarning = useMemo(() => {
    if (!selectedEmp || type !== 'Week off' || !fromDate || !toDate) return '';
    const limit = getWeekOffLimit(selectedEmp);
    if (!limit) return '';
    const used = countWeekOffsInCycle(
      selectedEmp.id,
      fromDate,
      settings.cycleStartDay,
      attendanceMap
    );
    const reqDays = calcDaysInclusive(fromDate, toDate);
    if (used + reqDays > limit) {
      return `Warning: ${selectedEmp.name} has already used ${used} of ${limit} week off(s) this cycle. Requesting ${reqDays} more day(s) will mark excess days as Absent on approval.`;
    }
    return '';
  }, [selectedEmp, type, fromDate, toDate, settings.cycleStartDay, attendanceMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaves.filter((l) => {
      if (statusFilter !== 'All' && l.status !== statusFilter) return false;
      if (q) {
        return (
          l.employeeName.toLowerCase().includes(q) ||
          l.type.toLowerCase().includes(q) ||
          (l.reason || '').toLowerCase().includes(q) ||
          l.dept.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [leaves, statusFilter, search]);

  const openNew = () => {
    setEditing(null);
    setEmpId(employees[0]?.id || '');
    setType('Week off');
    setFromDate(getLocalToday());
    setToDate(getLocalToday());
    setReason('');
    setModalOpen(true);
  };

  const openEdit = (l: LeaveRequest) => {
    setEditing(l);
    setEmpId(l.employeeId);
    setType(l.type);
    setFromDate(l.fromDate);
    setToDate(l.toDate);
    setReason(l.reason || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp) {
      showToast('Select an employee.', 'warning');
      return;
    }
    if (!fromDate || !toDate || toDate < fromDate) {
      showToast('Select a valid date range.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveLeave(
        {
          employee: selectedEmp,
          type,
          fromDate,
          toDate,
          reason,
          status: editing?.status || 'Pending',
        },
        editing?.id
      );
      showToast(editing ? 'Leave request updated.' : 'Leave request submitted.', 'success');
      setModalOpen(false);
    } catch {
      showToast('Could not save leave request.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (l: LeaveRequest) => {
    const emp = employees.find((e) => e.id === l.employeeId);
    await setLeaveStatus(l, 'Approved');

    if (emp) {
      const dates = expandDateRange(l.fromDate, l.toDate, 62);
      const limit = getWeekOffLimit(emp);
      let usedCount = l.type === 'Week off'
        ? countWeekOffsInCycle(emp.id, dates[0], settings.cycleStartDay, attendanceMap)
        : 0;
      let flipped = 0;

      for (const d of dates) {
        let statusToSet: 'Week off' | 'Absent' =
          l.type === 'Week off' ? 'Week off' : 'Absent';
        if (l.type === 'Week off' && limit > 0) {
          if (usedCount >= limit) {
            statusToSet = 'Absent';
            flipped += 1;
          } else {
            usedCount += 1;
          }
        }
        const existing = attendanceMap.get(`${d}_${emp.id}`);
        await saveAttendance({
          date: d,
          employee: emp,
          status: statusToSet,
          locked: true,
          isUpdate: Boolean(existing),
        });
      }

      if (flipped > 0) {
        showToast(
          `Approved. ${flipped} day(s) exceeded week-off limit and were marked Absent.`,
          'warning'
        );
        return;
      }
    }
    showToast('Leave approved and synced to attendance.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Leave requests
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {leaves.filter((l) => l.status === 'Pending').length} pending · {leaves.length} total
          </p>
        </div>
        {employees.length > 0 && (
          <button type="button" onClick={openNew} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" /> Request leave
          </button>
        )}
      </div>

      {/* Filters */}
      <div className={`${cardCls} p-4 flex flex-col sm:flex-row gap-3`}>
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff, type, or reason..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 shrink-0">
          {(['All', 'Pending', 'Approved', 'Rejected'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === s
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No leave requests"
          description="Submit a week off, casual, sick, or absent request to track approvals."
          actionLabel={employees.length > 0 ? 'Request leave' : undefined}
          onAction={employees.length > 0 ? openNew : undefined}
        />
      ) : (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 whitespace-nowrap">Employee</th>
                  <th className="px-4 py-3 whitespace-nowrap">Type & reason</th>
                  <th className="px-4 py-3 whitespace-nowrap">Dates</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map((lv) => {
                  const statusTone =
                    lv.status === 'Approved'
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : lv.status === 'Rejected'
                      ? 'text-rose-800 dark:text-rose-300'
                      : 'text-amber-800 dark:text-amber-300';
                  return (
                    <tr
                      key={lv.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {lv.employeeName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {lv.dept}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800 dark:text-slate-200">{lv.type}</p>
                        {lv.reason && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                            {lv.reason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatDDMMYYYY(lv.fromDate)} – {formatDDMMYYYY(lv.toDate)}
                        <span className="ml-1.5 font-sans text-slate-500">
                          ({lv.days} d)
                        </span>
                      </td>
                      <td className={`px-4 py-3 whitespace-nowrap text-xs font-semibold ${statusTone}`}>
                        {lv.status}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          {isManager && lv.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApprove(lv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await setLeaveStatus(lv, 'Rejected');
                                  showToast('Leave rejected.', 'info');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                              >
                                <X className="w-3.5 h-3.5" /> Reject
                              </button>
                            </>
                          )}
                          {(lv.status === 'Pending' || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => openEdit(lv)}
                              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              aria-label="Edit leave"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(lv.status === 'Pending' || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(lv)}
                              className={btnDangerGhostCls}
                              aria-label="Delete leave"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit leave request' : 'Request leave'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={labelCls}>Employee</label>
            <select
              disabled={Boolean(editing)}
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              className={inputCls}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Leave type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as LeaveType)}
              className={inputCls}
            >
              {LEAVE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>From</label>
              <input
                type="date"
                required
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  if (toDate < e.target.value) setToDate(e.target.value);
                }}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>To</label>
              <input
                type="date"
                required
                min={fromDate}
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          {weekOffWarning && (
            <div className="px-3 py-2.5 text-xs rounded-lg bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
              {weekOffWarning}
            </div>
          )}

          <div>
            <label className={labelCls}>Reason (optional)</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional note..."
              className={inputCls}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className={btnSecondaryCls}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Submit request'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete leave request?"
        description="This removes the leave request permanently."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteLeave(deleteTarget.id);
            showToast('Leave request deleted.', 'info');
          } catch {
            showToast('Could not delete leave request.', 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
