import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Trash2, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import {
  formatDDMMYYYY,
  formatPermissionRange,
  formatTime12,
  getDayShort,
  getLocalToday,
  timeToMinutes,
} from '../../lib/dates';
import { countWeekOffsInCycle, getWeekOffLimit } from '../../lib/hrLogic';
import {
  AttendanceRegularization,
  AttendanceStatus,
  RegularizationStatus,
} from '../../types/hr';
import {
  btnDangerGhostCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  ConfirmDialog,
  EmptyState,
  InitialsAvatar,
  inputCls,
  labelCls,
  useToast,
} from '../UiPrimitives';

type RegStatus = Exclude<AttendanceStatus, 'Public Holiday'>;

const REG_STATUSES: RegStatus[] = [
  'Present',
  'Permission',
  'Half day',
  'Absent',
  'Week off',
];

const STATUS_TEXT_CLS: Record<RegularizationStatus, string> = {
  Pending: 'text-amber-700 dark:text-amber-400',
  Approved: 'text-green-800 dark:text-green-400',
  Rejected: 'text-rose-700 dark:text-rose-400',
};

function summarizeAttendance(
  status?: string,
  inTime?: string,
  outTime?: string,
  permFrom?: string,
  permTo?: string
): string {
  if (!status) return 'Not marked';
  const parts = [status];
  if (inTime || outTime) {
    parts.push(`${formatTime12(inTime) || '-'} – ${formatTime12(outTime) || 'Pending'}`);
  }
  const perm = formatPermissionRange(permFrom, permTo);
  if (perm) parts.push(`Perm: ${perm}`);
  return parts.join(' · ');
}

export function RegularizationPanel() {
  const { isManager, isAdmin } = useAuth();
  const {
    settings,
    employees,
    attendanceMap,
    regularizations,
    submitRegularization,
    reviewRegularization,
    deleteRegularization,
  } = useHrData();
  const { showToast } = useToast();

  const today = getLocalToday();
  const trackedStaff = useMemo(
    () => employees.filter((e) => e.attendanceEnabled && e.status === 'Active'),
    [employees]
  );

  const [empId, setEmpId] = useState(trackedStaff[0]?.id || '');
  const [date, setDate] = useState(today);
  const [reqStatus, setReqStatus] = useState<RegStatus>('Present');
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
  const [permFrom, setPermFrom] = useState('');
  const [permTo, setPermTo] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [filterStatus, setFilterStatus] = useState<RegularizationStatus | 'All'>(
    isManager ? 'Pending' : 'All'
  );
  const [reviewerNotes, setReviewerNotes] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRegularization | null>(null);

  useEffect(() => {
    if (!trackedStaff.some((e) => e.id === empId)) {
      setEmpId(trackedStaff[0]?.id || '');
    }
  }, [trackedStaff, empId]);

  const selectedEmp = useMemo(
    () => trackedStaff.find((e) => e.id === empId) || null,
    [trackedStaff, empId]
  );

  const currentLog = useMemo(
    () => (selectedEmp ? attendanceMap.get(`${date}_${selectedEmp.id}`) : undefined),
    [attendanceMap, date, selectedEmp]
  );

  const weekOffUsed = selectedEmp
    ? countWeekOffsInCycle(selectedEmp.id, date, settings.cycleStartDay, attendanceMap)
    : 0;
  const weekOffLimit = getWeekOffLimit(selectedEmp);

  const isTimed =
    reqStatus === 'Present' || reqStatus === 'Permission' || reqStatus === 'Half day';

  const handlePrefill = () => {
    if (!currentLog) return;
    if (currentLog.status !== 'Public Holiday') {
      setReqStatus(currentLog.status);
    }
    setInTime(currentLog.inTime || '');
    setOutTime(currentLog.outTime || '');
    setPermFrom(currentLog.permFrom || '');
    setPermTo(currentLog.permTo || '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp) {
      showToast('Select a staff member.', 'warning');
      return;
    }
    if (!date || date > today) {
      showToast('Choose today or a past date.', 'warning');
      return;
    }
    if (isTimed && !inTime) {
      showToast('IN time is required for this status.', 'warning');
      return;
    }
    if (isTimed && ((permFrom && !permTo) || (!permFrom && permTo))) {
      showToast('Enter both Permission From and To times.', 'warning');
      return;
    }
    if (reqStatus === 'Permission' && (!permFrom || !permTo)) {
      showToast('Enter Permission From and To times.', 'warning');
      return;
    }
    if (permFrom && permTo && timeToMinutes(permFrom) === timeToMinutes(permTo)) {
      showToast('Permission start and end times cannot match.', 'warning');
      return;
    }
    if (!reason.trim()) {
      showToast('Enter a reason for regularization.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      await submitRegularization({
        employee: selectedEmp,
        date,
        requestedStatus: reqStatus,
        inTime: isTimed ? inTime : '',
        outTime: isTimed ? outTime : '',
        permFrom: isTimed ? permFrom : '',
        permTo: isTimed ? permTo : '',
        reason: reason.trim(),
      });
      setReason('');
      setInTime('');
      setOutTime('');
      setPermFrom('');
      setPermTo('');
      showToast('Regularization request submitted for approval.', 'success');
    } catch {
      showToast('Could not submit request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (
    reg: AttendanceRegularization,
    decision: Exclude<RegularizationStatus, 'Pending'>
  ) => {
    setReviewingId(reg.id);
    try {
      await reviewRegularization({
        reg,
        decision,
        reviewerNote: reviewerNotes[reg.id] || '',
      });
      setReviewerNotes((prev) => {
        const next = { ...prev };
        delete next[reg.id];
        return next;
      });
      showToast(
        decision === 'Approved'
          ? `Approved and updated attendance for ${formatDDMMYYYY(reg.date)}.`
          : `Rejected request for ${formatDDMMYYYY(reg.date)}.`,
        decision === 'Approved' ? 'success' : 'info'
      );
    } catch {
      showToast('Could not update request.', 'error');
    } finally {
      setReviewingId(null);
    }
  };

  const filteredRequests = useMemo(
    () =>
      filterStatus === 'All'
        ? regularizations
        : regularizations.filter((r) => r.status === filterStatus),
    [regularizations, filterStatus]
  );

  const pendingCount = useMemo(
    () => regularizations.filter((r) => r.status === 'Pending').length,
    [regularizations]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
      {/* Request Form */}
      <form onSubmit={handleSubmit} className={`${cardCls} p-5 lg:col-span-2 space-y-4`}>
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            New request
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Request a correction for a missed punch or past date. Once approved, attendance updates automatically.
          </p>
        </div>

        {trackedStaff.length === 0 ? (
          <div className="px-3 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
            {isManager
              ? 'No active employees have Attendance enabled yet. Turn Attendance ON in Employees to submit new requests.'
              : 'Your login email is not linked to an active employee record yet. Ask your Admin to update your email in Employees (or click Sync email in Settings → Team Access).'}
          </div>
        ) : null}

        {(isManager || trackedStaff.length > 1) ? (
          <div>
            <label className={labelCls}>Staff member</label>
            <select
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              className={inputCls}
            >
              {trackedStaff.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.code}) · {e.dept}
                </option>
              ))}
            </select>
          </div>
        ) : (
          selectedEmp && (
            <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-slate-100">{selectedEmp.name}</strong> ({selectedEmp.code}) · {selectedEmp.dept}
            </div>
          )
        )}

        <div>
          <label className={labelCls}>Date to regularize *</label>
          <input
            type="date"
            required
            value={date}
            max={today}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className={inputCls}
          />
          <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-400 truncate">
              Current:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {summarizeAttendance(
                  currentLog?.status,
                  currentLog?.inTime,
                  currentLog?.outTime,
                  currentLog?.permFrom,
                  currentLog?.permTo
                )}
              </strong>
            </span>
            {currentLog && (
              <button
                type="button"
                onClick={handlePrefill}
                className="text-blue-700 dark:text-blue-400 font-medium whitespace-nowrap hover:underline"
              >
                Use times
              </button>
            )}
          </div>
        </div>

        <div>
          <label className={labelCls}>Requested status *</label>
          <select
            value={reqStatus}
            onChange={(e) => setReqStatus(e.target.value as RegStatus)}
            className={inputCls}
          >
            {REG_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {reqStatus === 'Week off' && weekOffLimit > 0 && weekOffUsed >= weekOffLimit && (
            <p className="mt-1.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 rounded-lg px-3 py-2">
              Week-off limit ({weekOffLimit}/cycle) already reached ({weekOffUsed} used).
            </p>
          )}
        </div>

        {isTimed && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>IN time *</label>
                <input
                  type="time"
                  required
                  value={inTime}
                  onChange={(e) => setInTime(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>OUT time (opt)</label>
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
                  Permission from {reqStatus === 'Permission' ? '*' : '(opt)'}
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

        <div>
          <label className={labelCls}>Reason *</label>
          <textarea
            rows={2}
            required
            maxLength={400}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Forgot to punch OUT / biometric issue / client site visit"
            className={inputCls}
          />
        </div>

        <button
          type="submit"
          disabled={submitting || trackedStaff.length === 0}
          className={`${btnPrimaryCls} w-full`}
        >
          {submitting ? 'Submitting...' : 'Submit request'}
        </button>
      </form>

      {/* Requests List */}
      <div className={`${cardCls} lg:col-span-3 overflow-hidden`}>
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isManager ? 'Regularization requests' : 'My requests'}
              {pendingCount > 0 ? ` (${pendingCount} pending)` : ''}
            </h3>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
            {(['Pending', 'Approved', 'Rejected', 'All'] as const).map((st) => {
              const count =
                st === 'All'
                  ? regularizations.length
                  : regularizations.filter((r) => r.status === st).length;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors tabular-nums whitespace-nowrap ${
                    filterStatus === st
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {st}
                  {count > 0 && st === 'Pending' ? ` (${count})` : ''}
                </button>
              );
            })}
          </div>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No regularization requests"
              description={
                filterStatus === 'Pending'
                  ? 'All caught up — no pending attendance corrections.'
                  : 'Submitted attendance regularization requests will appear here.'
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredRequests.map((reg) => {
              const existing = attendanceMap.get(`${reg.date}_${reg.employeeId}`);
              const busy = reviewingId === reg.id;
              return (
                <div key={reg.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <InitialsAvatar name={reg.employeeName} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {formatDDMMYYYY(reg.date)} ({getDayShort(reg.date)})
                          {isManager && (
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              {' '}· {reg.employeeName} ({reg.employeeCode})
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {reg.dept}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${STATUS_TEXT_CLS[reg.status]}`}
                    >
                      {reg.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="block text-[11px] text-slate-400 mb-0.5">Current log</span>
                      <span className="text-slate-700 dark:text-slate-300 font-mono">
                        {summarizeAttendance(
                          existing?.status,
                          existing?.inTime,
                          existing?.outTime,
                          existing?.permFrom,
                          existing?.permTo
                        )}
                      </span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/60">
                      <span className="block text-[11px] text-blue-600 dark:text-blue-400 mb-0.5">Requested</span>
                      <span className="text-blue-900 dark:text-blue-200 font-mono font-medium">
                        {summarizeAttendance(
                          reg.requestedStatus,
                          reg.inTime,
                          reg.outTime,
                          reg.permFrom,
                          reg.permTo
                        )}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    <span className="text-slate-400">Reason:</span> {reg.reason}
                  </p>
                  {reg.reviewerNote && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      <span className="text-slate-400">Reviewer note:</span> {reg.reviewerNote}
                    </p>
                  )}

                  {isManager && reg.status === 'Pending' && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={300}
                        placeholder="Optional reviewer note..."
                        value={reviewerNotes[reg.id] || ''}
                        onChange={(e) =>
                          setReviewerNotes((prev) => ({ ...prev, [reg.id]: e.target.value }))
                        }
                        className={`${inputCls} flex-1 text-xs`}
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(reg, 'Approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(reg, 'Rejected')}
                          className={`${btnSecondaryCls} text-xs py-1.5 px-3`}
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </div>
                  )}

                  {(isAdmin || reg.status === 'Pending') && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(reg)}
                        className={`${btnDangerGhostCls} text-xs`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />{' '}
                        {reg.status === 'Pending' ? 'Cancel request' : 'Delete'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete regularization request?"
        description="This removes the request record. Approved attendance logs will not be changed."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteRegularization(deleteTarget.id);
          setDeleteTarget(null);
          showToast('Request deleted.', 'info');
        }}
      />
    </div>
  );
}
