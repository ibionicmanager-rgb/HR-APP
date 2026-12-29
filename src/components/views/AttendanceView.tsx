import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import {
  formatDDMMYYYY,
  formatDuration,
  formatPermissionRange,
  formatTime12,
  getDayShort,
  getLocalToday,
  timeToMinutes,
} from '../../lib/dates';
import {
  countWeekOffsInCycle,
  getWeekOffLimit,
  resolveDayDisplayStatus,
} from '../../lib/hrLogic';
import { AttendanceStatus } from '../../types/hr';
import {
  AttendanceLegend,
  btnDangerGhostCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  ConfirmDialog,
  EmptyState,
  getAttendanceCellClass,
  inputCls,
  labelCls,
  TableSkeleton,
  useToast,
} from '../UiPrimitives';

const MARK_STATUSES: AttendanceStatus[] = [
  'Present',
  'Permission',
  'Absent',
  'Week off',
];

export function AttendanceView({
  onOpenRegularization,
}: {
  onOpenRegularization?: () => void;
} = {}) {
  const { isManager } = useAuth();
  const {
    loading,
    settings,
    employees,
    attendanceMap,
    holidaysMap,
    leaves,
    regularizations,
    saveAttendance,
  } = useHrData();
  const { showToast } = useToast();

  const today = getLocalToday();
  const [date, setDate] = useState(today);
  const effectiveDate = isManager ? date : today;
  const [deptFilter, setDeptFilter] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState('');

  const pendingRegCount = useMemo(
    () => regularizations.filter((r) => r.status === 'Pending').length,
    [regularizations]
  );

  const [statusChoice, setStatusChoice] = useState<AttendanceStatus | ''>('');
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
  const [permFrom, setPermFrom] = useState('');
  const [permTo, setPermTo] = useState('');
  const [notes, setNotes] = useState('');

  // Locked record updates
  const [outOnly, setOutOnly] = useState('');
  const [permEditOpen, setPermEditOpen] = useState(false);
  const [permEditFrom, setPermEditFrom] = useState('');
  const [permEditTo, setPermEditTo] = useState('');
  const [confirmPermDel, setConfirmPermDel] = useState(false);
  const [saving, setSaving] = useState(false);

  const trackedStaff = useMemo(
    () =>
      employees.filter(
        (e) => e.attendanceEnabled && e.status === 'Active' && (!deptFilter || e.dept === deptFilter)
      ),
    [employees, deptFilter]
  );

  const depts = useMemo(
    () =>
      Array.from(new Set(employees.filter((e) => e.attendanceEnabled).map((e) => e.dept))).sort(),
    [employees]
  );

  useEffect(() => {
    if (!trackedStaff.some((e) => e.id === selectedEmpId)) {
      setSelectedEmpId(trackedStaff[0]?.id || '');
    }
  }, [trackedStaff, selectedEmpId]);

  const selectedEmp = useMemo(
    () => trackedStaff.find((e) => e.id === selectedEmpId) || null,
    [trackedStaff, selectedEmpId]
  );

  const existingRecord = useMemo(
    () => (selectedEmp ? attendanceMap.get(`${effectiveDate}_${selectedEmp.id}`) : undefined),
    [attendanceMap, effectiveDate, selectedEmp]
  );

  useEffect(() => {
    setStatusChoice('');
    setInTime('');
    setOutTime('');
    setPermFrom('');
    setPermTo('');
    setNotes('');
    setOutOnly('');
    setPermEditOpen(false);
    setConfirmPermDel(false);
  }, [effectiveDate, selectedEmpId]);

  const holidayToday = holidaysMap.get(effectiveDate);
  const weekOffUsed = selectedEmp
    ? countWeekOffsInCycle(selectedEmp.id, effectiveDate, settings.cycleStartDay, attendanceMap)
    : 0;
  const weekOffLimit = getWeekOffLimit(selectedEmp);

  const validatePermissionRange = (pf: string, pt: string): string | null => {
    if ((pf && !pt) || (!pf && pt)) return 'Enter both Permission From and To times.';
    if (pf && pt) {
      const a = timeToMinutes(pf);
      const b = timeToMinutes(pt);
      if (a === null || b === null) return 'Invalid permission time.';
      if (a === b) return 'Permission start and end times cannot be the same.';
    }
    return null;
  };

  const handleSaveNew = async () => {
    if (!selectedEmp || !statusChoice) {
      showToast('Select a staff member and status.', 'warning');
      return;
    }
    if (!isManager && effectiveDate !== getLocalToday()) {
      showToast('Staff can only mark attendance for today.', 'warning');
      return;
    }
    if (existingRecord) {
      showToast('Already saved and locked. Use Regularization or Edit Attendance to change.', 'warning');
      return;
    }

    let finalStatus: AttendanceStatus = statusChoice;
    let warningMsg = '';

    if (finalStatus === 'Week off' && weekOffLimit > 0 && weekOffUsed >= weekOffLimit) {
      finalStatus = 'Absent';
      warningMsg = `Week-off limit (${weekOffLimit}/cycle) reached. Marked as Absent.`;
    }

    if (finalStatus === 'Present' || finalStatus === 'Permission') {
      if (!inTime) {
        showToast('IN time is compulsory.', 'warning');
        return;
      }
      if (finalStatus === 'Permission' && (!permFrom || !permTo)) {
        showToast('Enter permission From and To time.', 'warning');
        return;
      }
      const permErr = validatePermissionRange(permFrom, permTo);
      if (permErr) {
        showToast(permErr, 'warning');
        return;
      }
    }

    setSaving(true);
    try {
      await saveAttendance({
        date: effectiveDate,
        employee: selectedEmp,
        status: finalStatus,
        inTime,
        outTime,
        permFrom,
        permTo,
        notes,
        locked: true,
        isUpdate: false,
      });
      setStatusChoice('');
      showToast(warningMsg || 'Attendance saved and locked.', warningMsg ? 'warning' : 'success');
    } catch {
      showToast('Could not save attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOut = async () => {
    if (!selectedEmp || !existingRecord) return;
    if (!isManager && effectiveDate !== getLocalToday()) {
      showToast('Staff can only update today’s attendance. Use Regularization for past dates.', 'warning');
      return;
    }
    if (!outOnly) {
      showToast('Enter OUT time.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveAttendance({
        date: effectiveDate,
        employee: selectedEmp,
        status: existingRecord.status,
        inTime: existingRecord.inTime,
        outTime: outOnly,
        permFrom: existingRecord.permFrom,
        permTo: existingRecord.permTo,
        notes: existingRecord.notes,
        locked: true,
        isUpdate: true,
        isStaffSelfUpdate: !isManager,
      });
      setOutOnly('');
      showToast('OUT time saved.', 'success');
    } catch {
      showToast('Could not save OUT time.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePermission = async () => {
    if (!selectedEmp || !existingRecord) return;
    if (!isManager && effectiveDate !== getLocalToday()) {
      showToast('Staff can only update today’s attendance. Use Regularization for past dates.', 'warning');
      return;
    }
    if (!permEditFrom || !permEditTo) {
      showToast('Enter permission From and To time.', 'warning');
      return;
    }
    const err = validatePermissionRange(permEditFrom, permEditTo);
    if (err) {
      showToast(err, 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveAttendance({
        date: effectiveDate,
        employee: selectedEmp,
        status: existingRecord.status,
        inTime: existingRecord.inTime,
        outTime: existingRecord.outTime,
        permFrom: permEditFrom,
        permTo: permEditTo,
        notes: existingRecord.notes,
        locked: true,
        isUpdate: true,
        isStaffSelfUpdate: !isManager,
      });
      setPermEditOpen(false);
      showToast('Permission time saved.', 'success');
    } catch {
      showToast('Could not save permission time.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePermission = async () => {
    if (!selectedEmp || !existingRecord) return;
    if (!isManager && effectiveDate !== getLocalToday()) {
      showToast('Staff can only update today’s attendance. Use Regularization for past dates.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveAttendance({
        date: effectiveDate,
        employee: selectedEmp,
        status: existingRecord.status === 'Permission' ? 'Present' : existingRecord.status,
        inTime: existingRecord.inTime,
        outTime: existingRecord.outTime,
        permFrom: '',
        permTo: '',
        notes: existingRecord.notes,
        locked: true,
        isUpdate: true,
        isStaffSelfUpdate: !isManager,
      });
      setConfirmPermDel(false);
      showToast('Permission removed.', 'info');
    } catch {
      showToast('Could not remove permission.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <TableSkeleton rows={6} />;

  if (!employees.some((e) => e.attendanceEnabled && e.status === 'Active')) {
    if (!isManager && employees.length === 0) {
      return (
        <EmptyState
          title="Employee profile not linked"
          description="Your login email is not linked to an employee record yet. Ask your Admin to update your email in Employees (or click Sync email in Settings → Team Access)."
        />
      );
    }
    if (isManager && employees.length === 0) {
      return (
        <EmptyState
          title="No employees yet"
          description="Add employees in the Employees tab, or load your backup in Settings → Backup / Restore."
        />
      );
    }
    return (
      <EmptyState
        title="No staff enabled for attendance"
        description="Turn Attendance ON for active employees in the Employees tab to start marking daily logs."
      />
    );
  }

  return (
    <div className="space-y-6">
      {onOpenRegularization && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onOpenRegularization}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
          >
            {isManager
              ? pendingRegCount > 0
                ? `${pendingRegCount} pending regularization request(s) → Review`
                : 'Open Regularization →'
              : 'Missed a past day or wrong punch? Request regularization →'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        {/* Mark Attendance Card */}
        <div className={`${cardCls} p-5 lg:col-span-2 space-y-4`}>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Mark attendance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isManager
                ? 'IN times lock after saving. All times display in 12-hour format.'
                : 'Locked to today only. Use Regularization for past date corrections.'}
            </p>
          </div>

          {holidayToday && (
            <div className="px-3 py-2.5 rounded-lg bg-purple-50 text-purple-900 dark:bg-purple-950/60 dark:text-purple-200 text-xs font-medium">
              {formatDDMMYYYY(effectiveDate)} is marked as {holidayToday.type}: {holidayToday.name} (paid, does not count against week-off limits).
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
            <div>
              <label className={labelCls}>Date</label>
              {isManager ? (
                <input
                  type="date"
                  value={date}
                  max={today}
                  onChange={(e) => e.target.value && setDate(e.target.value)}
                  className={inputCls}
                />
              ) : (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100">
                  <span className="font-mono tabular-nums font-medium">
                    {formatDDMMYYYY(today)} · {getDayShort(today)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <Lock className="w-3 h-3" /> Today locked
                  </span>
                </div>
              )}
            </div>
            {(isManager || depts.length > 1) && (
              <div>
                <label className={labelCls}>Department</label>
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
              </div>
            )}
            <div>
              <label className={labelCls}>Staff member</label>
              {!isManager && trackedStaff.length === 1 ? (
                <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100">
                  {trackedStaff[0].name} ({trackedStaff[0].code}) · {trackedStaff[0].dept}
                </div>
              ) : (
                <select
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className={inputCls}
                >
                  {trackedStaff.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.code}) · {e.dept}
                    </option>
                  ))}
                </select>
              )}
              {selectedEmp && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Week offs used this cycle:{' '}
                  <span className="font-mono tabular-nums font-medium">
                    {weekOffUsed}
                    {weekOffLimit > 0 ? ` / ${weekOffLimit}` : ' (no limit)'}
                  </span>
                </p>
              )}
            </div>
          </div>

          {/* Existing locked record */}
          {existingRecord ? (
            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              {(() => {
                const resolved = resolveDayDisplayStatus(
                  effectiveDate,
                  selectedEmp!.id,
                  attendanceMap,
                  holidaysMap,
                  leaves
                );
                return (
                  <div className={`p-3.5 rounded-lg text-sm ${getAttendanceCellClass(resolved.key)}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{existingRecord.status}</span>
                      <span className="inline-flex items-center gap-1 text-xs opacity-80">
                        <Lock className="w-3 h-3" /> Locked
                      </span>
                    </div>
                    {(existingRecord.status === 'Present' ||
                      existingRecord.status === 'Half day' ||
                      existingRecord.status === 'Permission') && (
                      <div className="mt-2 grid grid-cols-3 gap-2 text-xs tabular-nums font-mono">
                        <div>
                          <span className="block opacity-75 font-sans">IN</span>
                          <strong>{formatTime12(existingRecord.inTime) || '-'}</strong>
                        </div>
                        <div>
                          <span className="block opacity-75 font-sans">OUT</span>
                          <strong>{formatTime12(existingRecord.outTime) || 'Pending'}</strong>
                        </div>
                        <div>
                          <span className="block opacity-75 font-sans">Worked</span>
                          <strong>{formatDuration(existingRecord.workedMinutes) || '-'}</strong>
                        </div>
                      </div>
                    )}
                    {(existingRecord.lateMinutes || 0) > 0 && (
                      <p className="mt-2 text-xs">
                        Late by <strong className="font-mono tabular-nums">{formatDuration(existingRecord.lateMinutes)}</strong> hrs
                      </p>
                    )}
                    {(existingRecord.overtimeMinutes || 0) > 0 && (
                      <p className="mt-1 text-xs">
                        Overtime: <strong className="font-mono tabular-nums">{formatDuration(existingRecord.overtimeMinutes)}</strong> hrs
                      </p>
                    )}
                    {existingRecord.permFrom && existingRecord.permTo && (
                      <p className="mt-2 text-xs">
                        Permission: <strong className="font-mono tabular-nums">{formatPermissionRange(existingRecord.permFrom, existingRecord.permTo)}</strong>
                      </p>
                    )}
                    {existingRecord.notes && (
                      <p className="mt-2 text-xs break-words">
                        Remark: <strong>{existingRecord.notes}</strong>
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Add OUT time if missing */}
              {(existingRecord.status === 'Present' ||
                existingRecord.status === 'Half day' ||
                existingRecord.status === 'Permission') &&
                existingRecord.inTime &&
                !existingRecord.outTime && (
                  <div className="space-y-2">
                    <label className={labelCls}>Record OUT time</label>
                    <div className="flex gap-2">
                      <input
                        type="time"
                        value={outOnly}
                        onChange={(e) => setOutOnly(e.target.value)}
                        className={inputCls}
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleSaveOut}
                        className={btnPrimaryCls}
                      >
                        Save OUT
                      </button>
                    </div>
                  </div>
                )}

              {/* Permission add / edit / delete */}
              {(existingRecord.status === 'Present' ||
                existingRecord.status === 'Half day' ||
                existingRecord.status === 'Permission') &&
                existingRecord.inTime && (isManager || !existingRecord.outTime) && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {!existingRecord.permFrom && !permEditOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          setPermEditFrom('');
                          setPermEditTo('');
                          setPermEditOpen(true);
                        }}
                        className={btnSecondaryCls}
                      >
                        Add permission time
                      </button>
                    )}

                    {existingRecord.permFrom && !permEditOpen && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPermEditFrom(existingRecord.permFrom || '');
                            setPermEditTo(existingRecord.permTo || '');
                            setPermEditOpen(true);
                          }}
                          className={btnSecondaryCls}
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit permission
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPermDel(true)}
                          className={btnDangerGhostCls}
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    )}

                    {permEditOpen && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={labelCls}>Permission from</label>
                            <input
                              type="time"
                              value={permEditFrom}
                              onChange={(e) => setPermEditFrom(e.target.value)}
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className={labelCls}>Permission to</label>
                            <input
                              type="time"
                              value={permEditTo}
                              onChange={(e) => setPermEditTo(e.target.value)}
                              className={inputCls}
                            />
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={handleSavePermission}
                            className={btnPrimaryCls}
                          >
                            Save permission
                          </button>
                          <button
                            type="button"
                            onClick={() => setPermEditOpen(false)}
                            className={btnSecondaryCls}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {existingRecord.outTime && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Day locked. Managers can make corrections in Edit Attendance.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label className={labelCls}>Status</label>
                <div className="grid grid-cols-2 gap-2">
                  {MARK_STATUSES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatusChoice(s)}
                      className={`px-3 py-2 text-sm font-medium rounded-lg border transition-colors ${
                        statusChoice === s
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {(statusChoice === 'Present' || statusChoice === 'Permission') && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>IN time *</label>
                      <input
                        type="time"
                        value={inTime}
                        onChange={(e) => setInTime(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>OUT time (optional)</label>
                      <input
                        type="time"
                        value={outTime}
                        onChange={(e) => setOutTime(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>
                        Permission from {statusChoice === 'Permission' ? '*' : '(opt)'}
                      </label>
                      <input
                        type="time"
                        value={permFrom}
                        onChange={(e) => setPermFrom(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Permission to</label>
                      <input
                        type="time"
                        value={permTo}
                        onChange={(e) => setPermTo(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                </>
              )}

              {statusChoice && (
                <>
                  <div>
                    <label className={labelCls}>
                      {statusChoice === 'Absent' ? 'Absent remark (optional)' : 'Remark / Note (optional)'}
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={
                        statusChoice === 'Absent'
                          ? 'Reason for absent (e.g. Sick, personal, uninformed)...'
                          : 'Short remark...'
                      }
                      className={inputCls}
                    />
                  </div>
                  {statusChoice === 'Week off' &&
                    weekOffLimit > 0 &&
                    weekOffUsed >= weekOffLimit && (
                      <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 rounded-lg px-3 py-2">
                        Monthly week-off limit ({weekOffLimit}) already reached. Saving will mark this day as Absent.
                      </p>
                    )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveNew}
                    className={`${btnPrimaryCls} w-full`}
                  >
                    {saving ? 'Saving...' : 'Save & lock'}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Daily Roster Table */}
        <div className={`${cardCls} lg:col-span-3 overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {formatDDMMYYYY(effectiveDate)} · {getDayShort(effectiveDate)}
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Click a row to select
              </span>
            </div>
            <AttendanceLegend />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 whitespace-nowrap">Staff</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 whitespace-nowrap">IN</th>
                  <th className="px-4 py-3 whitespace-nowrap">OUT</th>
                  <th className="px-4 py-3 whitespace-nowrap">Permission</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {trackedStaff.map((emp) => {
                  const resolved = resolveDayDisplayStatus(
                    effectiveDate,
                    emp.id,
                    attendanceMap,
                    holidaysMap,
                    leaves
                  );
                  const rec = resolved.record;
                  const active = emp.id === selectedEmpId;
                  return (
                    <tr
                      key={emp.id}
                      onClick={() => setSelectedEmpId(emp.id)}
                      className={`cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-50/60 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {emp.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {emp.dept}
                        </p>
                      </td>
                      <td className={`px-4 py-2.5 text-xs font-medium ${getAttendanceCellClass(resolved.key)}`}>
                        <div className="whitespace-nowrap">{resolved.label}</div>
                        {rec?.notes && (
                          <div className="text-[11px] font-normal opacity-85 truncate max-w-[180px]" title={rec.notes}>
                            {rec.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                        {formatTime12(rec?.inTime) || '-'}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                        {formatTime12(rec?.outTime) || '-'}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                        {formatPermissionRange(rec?.permFrom, rec?.permTo) || '-'}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-right font-mono tabular-nums text-xs font-medium text-slate-900 dark:text-slate-100">
                        {formatDuration(rec?.workedMinutes) || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmPermDel}
        title="Delete permission time?"
        description="This clears the permission range for this attendance record and recalculates worked hours."
        confirmLabel="Delete permission"
        destructive
        onCancel={() => setConfirmPermDel(false)}
        onConfirm={handleDeletePermission}
      />
    </div>
  );
}
