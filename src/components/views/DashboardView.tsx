import React, { useMemo } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import {
  formatDDMMYYYY,
  formatINR,
  formatTime12,
  getCurrentCycleMonth,
  getCycleForMonth,
  getLocalToday,
  monthLabel,
} from '../../lib/dates';
import {
  computePayrollForCycle,
  countWeekOffsInCycle,
  getWeekOffLimit,
} from '../../lib/hrLogic';
import { TabId } from '../../types/hr';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  InitialsAvatar,
  TableSkeleton,
  useToast,
} from '../UiPrimitives';

export function DashboardView({
  onNavigate,
}: {
  onNavigate: (tab: TabId) => void;
}) {
  const { isAdmin, isManager } = useAuth();
  const {
    loading,
    settings,
    employees,
    attendanceMap,
    leaves,
    expenses,
    payrollRecordsMap,
    holidaysMap,
    holidays,
    candidates,
    regularizations,
    tasks,
    setLeaveStatus,
    reviewRegularization,
    saveAttendance,
    seedSampleData,
  } = useHrData();
  const { showToast } = useToast();

  const today = getLocalToday();
  const curCycleMonth = getCurrentCycleMonth(settings.cycleStartDay);
  const curCycle = useMemo(
    () => getCycleForMonth(curCycleMonth, settings.cycleStartDay),
    [curCycleMonth, settings.cycleStartDay]
  );

  const trackedStaff = useMemo(
    () => employees.filter((e) => e.attendanceEnabled && e.status === 'Active'),
    [employees]
  );

  const todayStats = useMemo(() => {
    let present = 0;
    let presentComplete = 0;
    let permission = 0;
    let permissionComplete = 0;
    let outPending = 0;
    let absent = 0;
    let weekOff = 0;
    let holidayCount = 0;
    let notMarked = 0;
    let late = 0;
    const isTodayHoliday = holidaysMap.has(today);

    for (const emp of trackedStaff) {
      const rec = attendanceMap.get(`${today}_${emp.id}`);
      if (!rec) {
        if (!isTodayHoliday) notMarked += 1;
        continue;
      }
      if (rec.lateMinutes && rec.lateMinutes > 0) late += 1;
      const missingOut =
        (rec.status === 'Present' || rec.status === 'Half day' || rec.status === 'Permission') &&
        !rec.outTime;
      if (missingOut) outPending += 1;

      if (rec.status === 'Present' || rec.status === 'Half day') {
        present += 1;
        if (!missingOut) presentComplete += 1;
      } else if (rec.status === 'Permission') {
        permission += 1;
        if (!missingOut) permissionComplete += 1;
      } else if (rec.status === 'Absent') {
        absent += 1;
      } else if (rec.status === 'Week off') {
        weekOff += 1;
      } else if (rec.status === 'Public Holiday') {
        holidayCount += 1;
      }
    }

    return {
      present,
      presentComplete,
      permission,
      permissionComplete,
      outPending,
      absent,
      weekOff,
      holidayCount,
      notMarked,
      late,
      isTodayHoliday,
      holidayName: holidaysMap.get(today)?.name || '',
    };
  }, [trackedStaff, attendanceMap, holidaysMap, today]);

  const deptCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const emp of employees) {
      map.set(emp.dept || 'General', (map.get(emp.dept || 'General') || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [employees]);

  const pendingLeaves = useMemo(
    () => leaves.filter((l) => l.status === 'Pending'),
    [leaves]
  );

  const pendingRegs = useMemo(
    () => regularizations.filter((r) => r.status === 'Pending'),
    [regularizations]
  );

  const pendingTaskReviews = useMemo(
    () => tasks.filter((t) => t.status === 'Waiting for Review'),
    [tasks]
  );

  const payrollSummary = useMemo(() => {
    const rows = computePayrollForCycle(
      curCycleMonth,
      settings.cycleStartDay,
      employees,
      attendanceMap,
      expenses,
      payrollRecordsMap,
      holidaysMap
    );
    let paid = 0;
    let pending = 0;
    let paidCount = 0;
    for (const r of rows) {
      if (r.status === 'Paid') {
        paid += r.netPay;
        paidCount += 1;
      } else {
        pending += r.netPay;
      }
    }
    return { paid, pending, total: paid + pending, paidCount, staffCount: rows.length };
  }, [
    curCycleMonth,
    settings.cycleStartDay,
    employees,
    attendanceMap,
    expenses,
    payrollRecordsMap,
    holidaysMap,
  ]);

  const upcomingHolidays = useMemo(
    () => holidays.filter((h) => h.date >= today).slice(0, 4),
    [holidays, today]
  );

  const handleQuickApprove = async (leaveId: string) => {
    const leave = leaves.find((l) => l.id === leaveId);
    if (!leave) return;
    const emp = employees.find((e) => e.id === leave.employeeId);
    await setLeaveStatus(leave, 'Approved');

    // Sync attendance for Week off / Absent requests
    if (emp && (leave.type === 'Week off' || leave.type === 'Absent')) {
      const limit = getWeekOffLimit(emp);
      let cur = leave.fromDate;
      let flippedCount = 0;
      const limitMax = 62;
      let idx = 0;
      while (cur <= leave.toDate && idx < limitMax) {
        idx += 1;
        let finalStatus: 'Week off' | 'Absent' = leave.type;
        if (leave.type === 'Week off' && limit > 0) {
          const used = countWeekOffsInCycle(
            emp.id,
            cur,
            settings.cycleStartDay,
            attendanceMap
          );
          if (used >= limit) {
            finalStatus = 'Absent';
            flippedCount += 1;
          }
        }
        const existing = attendanceMap.get(`${cur}_${emp.id}`);
        await saveAttendance({
          date: cur,
          employee: emp,
          status: finalStatus,
          locked: true,
          isUpdate: Boolean(existing),
        });
        const dt = new Date(`${cur}T12:00:00`);
        dt.setDate(dt.getDate() + 1);
        cur = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      }
      if (flippedCount > 0) {
        showToast(
          `Leave approved. ${flippedCount} day(s) exceeded week-off limit and were marked Absent.`,
          'warning'
        );
        return;
      }
    }
    showToast('Leave request approved.', 'success');
  };

  const handleSeed = async () => {
    try {
      await seedSampleData();
      showToast('Sample HR records added.', 'success');
    } catch {
      showToast('Could not add sample records.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
        <TableSkeleton rows={5} />
      </div>
    );
  }

  if (employees.length === 0 && isAdmin) {
    return (
      <div className="space-y-4">
        <EmptyState
          title="Welcome to your HR workspace"
          description="Add your first employee to start tracking attendance, leave, expenses, and payroll. You can also load a small set of sample records to explore the workflow."
          actionLabel="Add employee"
          onAction={() => onNavigate('emp')}
        />
        <div className="flex justify-center">
          <button type="button" onClick={handleSeed} className={btnSecondaryCls}>
            Load sample data
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {formatDDMMYYYY(today)} · Cycle: {curCycle.label}
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            {todayStats.isTodayHoliday
              ? `Today is ${todayStats.holidayName}`
              : 'Today at a glance'}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onNavigate('att')} className={btnPrimaryCls}>
            Mark attendance
          </button>
          {isManager && (
            <button type="button" onClick={() => onNavigate('rep')} className={btnSecondaryCls}>
              Reports
            </button>
          )}
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`${cardCls} p-5`}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active staff</p>
          <p className="mt-2.5 text-[28px] leading-none font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
            {employees.filter((e) => e.status === 'Active').length}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {deptCounts.length} departments · {trackedStaff.length} tracked
          </p>
        </div>

        <div className={`${cardCls} p-5`}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Present today</p>
          <p className="mt-2.5 text-[28px] leading-none font-semibold tabular-nums font-mono text-green-800 dark:text-green-400">
            {todayStats.present + todayStats.permission}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {todayStats.outPending} OUT pending · {todayStats.late} late
          </p>
        </div>

        <div className={`${cardCls} p-5`}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Absent / Off</p>
          <p className="mt-2.5 text-[28px] leading-none font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
            {todayStats.absent}{' '}
            <span className="text-base font-normal text-slate-400">/ {todayStats.weekOff}</span>
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {todayStats.isTodayHoliday
              ? 'Paid holiday'
              : `${todayStats.notMarked} not marked`}
          </p>
        </div>

        <div className={`${cardCls} p-5`}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Payroll ({monthLabel(curCycleMonth).split(' ')[0]})
          </p>
          <p className="mt-2.5 text-[28px] leading-none font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
            ₹{formatINR(payrollSummary.pending)}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Pending · ₹{formatINR(payrollSummary.paid)} paid ({payrollSummary.paidCount}/{payrollSummary.staffCount})
          </p>
        </div>
      </div>

      {/* Live Today Attendance Distribution */}
      {trackedStaff.length > 0 && (
        <div className={`${cardCls} px-5 py-4 space-y-2.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Today&apos;s attendance distribution
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {trackedStaff.length - todayStats.notMarked} / {trackedStaff.length} marked
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
            {[
              { count: todayStats.presentComplete, cls: 'bg-green-800 dark:bg-green-600' },
              { count: todayStats.outPending, cls: 'bg-orange-400 dark:bg-orange-500' },
              { count: todayStats.permissionComplete, cls: 'bg-blue-500 dark:bg-blue-400' },
              { count: todayStats.absent, cls: 'bg-rose-500 dark:bg-rose-400' },
              { count: todayStats.weekOff, cls: 'bg-teal-500 dark:bg-teal-400' },
              { count: todayStats.holidayCount, cls: 'bg-purple-500 dark:bg-purple-400' },
            ].map((seg, i) =>
              seg.count > 0 ? (
                <div
                  key={i}
                  style={{ width: `${(seg.count / trackedStaff.length) * 100}%` }}
                  className={`${seg.cls} h-full transition-all duration-300`}
                />
              ) : null
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            <span>Present: <strong className="font-mono text-slate-900 dark:text-slate-100">{todayStats.present}</strong></span>
            <span>Permission: <strong className="font-mono text-slate-900 dark:text-slate-100">{todayStats.permission}</strong></span>
            <span>OUT pending: <strong className="font-mono text-slate-900 dark:text-slate-100">{todayStats.outPending}</strong></span>
            <span>Absent: <strong className="font-mono text-slate-900 dark:text-slate-100">{todayStats.absent}</strong></span>
            <span>Week off: <strong className="font-mono text-slate-900 dark:text-slate-100">{todayStats.weekOff}</strong></span>
            <span>Not marked: <strong className="font-mono text-slate-900 dark:text-slate-100">{todayStats.notMarked}</strong></span>
          </div>
        </div>
      )}

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column: Pending Approvals */}
        <div className="lg:col-span-2 space-y-6">
          {/* Pending Leave Approvals */}
          <div className={cardCls}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Pending leave requests
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {pendingLeaves.length} awaiting review
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('leave')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                View all <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {pendingLeaves.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No pending leave requests right now.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {pendingLeaves.slice(0, 6).map((lv) => (
                  <div
                    key={lv.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <InitialsAvatar name={lv.employeeName} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {lv.employeeName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {lv.type} · {formatDDMMYYYY(lv.fromDate)} to {formatDDMMYYYY(lv.toDate)} ({lv.days} d)
                          {lv.reason ? ` · ${lv.reason}` : ''}
                        </p>
                      </div>
                    </div>
                    {isManager && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleQuickApprove(lv.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await setLeaveStatus(lv, 'Rejected');
                            showToast('Leave rejected.', 'info');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Regularization Approvals */}
          <div className={cardCls}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Pending regularization requests
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {pendingRegs.length} awaiting review
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reg')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                View all <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {pendingRegs.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No pending regularization requests right now.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {pendingRegs.slice(0, 6).map((reg) => (
                  <div
                    key={reg.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <InitialsAvatar name={reg.employeeName} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {reg.employeeName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {formatDDMMYYYY(reg.date)} · {reg.requestedStatus}
                          {reg.inTime || reg.outTime
                            ? ` (${formatTime12(reg.inTime) || '-'} – ${formatTime12(reg.outTime) || 'Pending'})`
                            : ''}
                          {reg.reason ? ` · ${reg.reason}` : ''}
                        </p>
                      </div>
                    </div>
                    {isManager && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await reviewRegularization({ reg, decision: 'Approved' });
                              showToast(`Approved and updated attendance for ${formatDDMMYYYY(reg.date)}.`, 'success');
                            } catch {
                              showToast('Could not approve request.', 'error');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await reviewRegularization({ reg, decision: 'Rejected' });
                              showToast('Regularization rejected.', 'info');
                            } catch {
                              showToast('Could not reject request.', 'error');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Task Report Reviews */}
          {isManager && pendingTaskReviews.length > 0 && (
            <div className={cardCls}>
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Pending task report reviews
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {pendingTaskReviews.length} submitted for approval
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('task-review')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Review all <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {pendingTaskReviews.slice(0, 5).map((task) => (
                  <div
                    key={task.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <InitialsAvatar name={task.employeeName} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {task.employeeName} · {task.photoCount} photo{task.photoCount === 1 ? '' : 's'}
                          {task.submittedAt ? ` · ${task.submittedAt}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('task-review')}
                      className={`${btnSecondaryCls} px-3 py-1.5 text-xs`}
                    >
                      Open review
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Departments + Holidays */}
        <div className="space-y-6">
          <div className={cardCls}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                By department
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('emp')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Directory
              </button>
            </div>
            <div className="p-4 space-y-3">
              {deptCounts.map(([dept, count]) => {
                const max = Math.max(1, deptCounts[0]?.[1] || 1);
                return (
                  <div key={dept} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300 truncate">{dept}</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {count}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-slate-700 dark:bg-slate-300"
                        style={{ width: `${(count / max) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={cardCls}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Upcoming holidays
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('hol')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Manage
              </button>
            </div>
            {upcomingHolidays.length === 0 ? (
              <p className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
                No upcoming holidays scheduled.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {upcomingHolidays.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="text-slate-800 dark:text-slate-200 truncate">{h.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{h.type}</p>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 shrink-0">
                      {formatDDMMYYYY(h.date)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isManager && candidates.length > 0 && (
            <div className={`${cardCls} px-5 py-4 flex items-center justify-between`}>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Hiring pipeline</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {candidates.filter((c) => c.stage !== 'Rejected').length} active candidates
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('rec')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Open Hiring
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
