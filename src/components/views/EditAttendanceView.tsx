import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import {
  calcShiftStats,
  expandDateRange,
  formatDDMMYYYY,
  formatDuration,
  getDayShort,
  getLocalToday,
  timeToMinutes,
} from '../../lib/dates';
import {
  countWeekOffsInCycle,
  getWeekOffLimit,
  resolveDayDisplayStatus,
} from '../../lib/hrLogic';
import { AttendanceStatus, Employee } from '../../types/hr';
import {
  AttendanceLegend,
  btnDangerGhostCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  getAttendanceCellClass,
  InitialsAvatar,
  inputCls,
  labelCls,
  useToast,
} from '../UiPrimitives';

const EDIT_STATUSES: Array<AttendanceStatus | ''> = [
  '',
  'Present',
  'Permission',
  'Half day',
  'Absent',
  'Week off',
  'Public Holiday',
];

type AttendanceColorKey =
  | 'present'
  | 'out-pending'
  | 'permission'
  | 'half-day'
  | 'absent'
  | 'absent-pending'
  | 'week-off'
  | 'week-off-pending'
  | 'holiday'
  | 'none';

function getRowSurfaceClass(key: AttendanceColorKey): string {
  switch (key) {
    case 'present':
      return 'border border-green-700/50 bg-green-100/75 dark:border-green-700/80 dark:bg-green-950/50';
    case 'out-pending':
      return 'border border-orange-200/90 bg-orange-50/60 dark:border-orange-900/70 dark:bg-orange-950/25';
    case 'permission':
      return 'border border-blue-200/90 bg-blue-50/60 dark:border-blue-900/70 dark:bg-blue-950/25';
    case 'half-day':
      return 'border border-lime-200/90 bg-lime-50/60 dark:border-lime-900/70 dark:bg-lime-950/25';
    case 'absent':
      return 'border border-rose-200/90 bg-rose-50/60 dark:border-rose-900/70 dark:bg-rose-950/25';
    case 'absent-pending':
      return 'border border-amber-200/90 bg-amber-50/60 dark:border-amber-900/70 dark:bg-amber-950/25';
    case 'week-off':
    case 'week-off-pending':
      return 'border border-teal-200/90 bg-teal-50/60 dark:border-teal-900/70 dark:bg-teal-950/25';
    case 'holiday':
      return 'border border-purple-200/90 bg-purple-50/60 dark:border-purple-900/70 dark:bg-purple-950/25';
    default:
      return 'border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900/95';
  }
}

function getStatusSelectClass(key: AttendanceColorKey): string {
  switch (key) {
    case 'present':
      return 'border-green-800 bg-green-800 text-white font-medium dark:border-green-600 dark:bg-green-700 dark:text-white';
    case 'out-pending':
      return 'border-orange-300 bg-orange-50 text-orange-900 font-medium dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200';
    case 'permission':
      return 'border-blue-300 bg-blue-50 text-blue-900 font-medium dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200';
    case 'half-day':
      return 'border-lime-300 bg-lime-50 text-lime-900 font-medium dark:border-lime-800 dark:bg-lime-950/60 dark:text-lime-200';
    case 'absent':
      return 'border-rose-300 bg-rose-50 text-rose-900 font-medium dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200';
    case 'absent-pending':
      return 'border-amber-300 bg-amber-50 text-amber-900 font-medium dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200';
    case 'week-off':
    case 'week-off-pending':
      return 'border-teal-300 bg-teal-50 text-teal-900 font-medium dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200';
    case 'holiday':
      return 'border-purple-300 bg-purple-50 text-purple-900 font-medium dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200';
    default:
      return 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
  }
}

function getPreviewStatus(
  status: AttendanceStatus | '',
  outTime: string,
  fallback: { key: AttendanceColorKey; label: string }
): { key: AttendanceColorKey; label: string } {
  if (!status) return fallback;
  const outMissing =
    (status === 'Present' || status === 'Half day' || status === 'Permission') && !outTime;
  if (outMissing) return { key: 'out-pending', label: `${status} (OUT pending)` };
  if (status === 'Present') return { key: 'present', label: 'Present' };
  if (status === 'Permission') return { key: 'permission', label: 'Permission' };
  if (status === 'Half day') return { key: 'half-day', label: 'Half day' };
  if (status === 'Absent') return { key: 'absent', label: 'Absent' };
  if (status === 'Week off') return { key: 'week-off', label: 'Week off' };
  if (status === 'Public Holiday') return { key: 'holiday', label: 'Public Holiday' };
  return fallback;
}

function EditRow({
  date,
  emp,
}: {
  date: string;
  emp: Employee;
}) {
  const { isAdmin } = useAuth();
  const {
    settings,
    attendanceMap,
    holidaysMap,
    leaves,
    saveAttendance,
    deleteAttendance,
  } = useHrData();
  const { showToast } = useToast();

  const existing = attendanceMap.get(`${date}_${emp.id}`);
  const resolved = resolveDayDisplayStatus(date, emp.id, attendanceMap, holidaysMap, leaves);

  const [status, setStatus] = useState<AttendanceStatus | ''>(existing?.status || '');
  const [inTime, setInTime] = useState(existing?.inTime || '');
  const [outTime, setOutTime] = useState(existing?.outTime || '');
  const [permFrom, setPermFrom] = useState(existing?.permFrom || '');
  const [permTo, setPermTo] = useState(existing?.permTo || '');
  const [notes, setNotes] = useState(existing?.notes || '');
  const [saving, setSaving] = useState(false);

  const isTimed =
    status === 'Present' || status === 'Half day' || status === 'Permission';

  const previewStats = useMemo(
    () =>
      isTimed
        ? calcShiftStats(inTime, outTime, permFrom, permTo, emp.workStart, emp.workEnd)
        : { workedMinutes: 0, lateMinutes: 0, overtimeMinutes: 0 },
    [isTimed, inTime, outTime, permFrom, permTo, emp.workStart, emp.workEnd]
  );

  const handleSave = async () => {
    if (!status) {
      if (existing) {
        if (!isAdmin) {
          showToast('Only Admin can clear an attendance entry.', 'warning');
          return;
        }
        setSaving(true);
        try {
          await deleteAttendance(existing.id);
          showToast('Entry cleared.', 'info');
        } finally {
          setSaving(false);
        }
      }
      return;
    }

    if (isTimed && !inTime) {
      showToast('IN time is compulsory.', 'warning');
      return;
    }
    if (isTimed) {
      if ((permFrom && !permTo) || (!permFrom && permTo)) {
        showToast('Enter both Permission From and To times.', 'warning');
        return;
      }
      if (status === 'Permission' && (!permFrom || !permTo)) {
        showToast('Permission times are required for Permission status.', 'warning');
        return;
      }
      if (permFrom && permTo && timeToMinutes(permFrom) === timeToMinutes(permTo)) {
        showToast('Permission start and end cannot match.', 'warning');
        return;
      }
    }

    let finalStatus = status;
    let warn = '';
    if (finalStatus === 'Week off') {
      const limit = getWeekOffLimit(emp);
      if (limit > 0) {
        const used = countWeekOffsInCycle(
          emp.id,
          date,
          settings.cycleStartDay,
          attendanceMap
        );
        if (used >= limit) {
          finalStatus = 'Absent';
          setStatus('Absent');
          warn = `Week-off limit (${limit}/cycle) reached. Saved as Absent.`;
        }
      }
    }

    setSaving(true);
    try {
      await saveAttendance({
        date,
        employee: emp,
        status: finalStatus,
        inTime,
        outTime,
        permFrom,
        permTo,
        notes,
        locked: true,
        isUpdate: Boolean(existing),
      });
      showToast(warn || `Saved ${emp.name} (${formatDDMMYYYY(date)}).`, warn ? 'warning' : 'success');
    } catch {
      showToast('Could not save changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const preview = getPreviewStatus(status, outTime, resolved);

  return (
    <div className={`rounded-xl p-4 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none transition-colors duration-150 ${getRowSurfaceClass(preview.key)}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <InitialsAvatar name={emp.name} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {emp.name}{' '}
              <span className="font-normal text-xs text-slate-500 dark:text-slate-400 font-mono">
                {emp.code}
              </span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {emp.dept} · {formatDDMMYYYY(date)} ({getDayShort(date)})
            </p>
          </div>
          {preview.key !== 'none' ? (
            <span
              className={`px-2 py-0.5 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 ${getAttendanceCellClass(
                preview.key
              )}`}
            >
              {preview.label}
            </span>
          ) : (
            <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
              Not marked
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as AttendanceStatus | '')}
            className={`w-40 px-3 py-2 text-sm rounded-lg border transition-colors focus:border-blue-600 dark:focus:border-blue-400 ${getStatusSelectClass(
              preview.key
            )}`}
          >
            {EDIT_STATUSES.map((s) => (
              <option
                key={s || 'none'}
                value={s}
                className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100 font-normal"
              >
                {s || 'Not marked'}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className={btnPrimaryCls}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
          {existing && isAdmin && (
            <button
              type="button"
              onClick={async () => {
                await deleteAttendance(existing.id);
                setStatus('');
                setInTime('');
                setOutTime('');
                setPermFrom('');
                setPermTo('');
                showToast('Attendance entry deleted.', 'info');
              }}
              aria-label="Delete record"
              className={btnDangerGhostCls}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {isTimed && (
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className={labelCls}>IN *</label>
            <input
              type="time"
              value={inTime}
              onChange={(e) => setInTime(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>OUT</label>
            <input
              type="time"
              value={outTime}
              onChange={(e) => setOutTime(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Perm from</label>
            <input
              type="time"
              value={permFrom}
              onChange={(e) => setPermFrom(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Perm to</label>
            <input
              type="time"
              value={permTo}
              onChange={(e) => setPermTo(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Remark / Note</label>
            <input
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Reason..."
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Total</label>
            <div className="px-3 py-2 text-sm font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
              {formatDuration(previewStats.workedMinutes) || '0:00'}
            </div>
          </div>
        </div>
      )}

      {!isTimed && status !== '' && (
        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <label className={labelCls}>
            {status === 'Absent' ? 'Absent remark' : 'Remark / Note'}
          </label>
          <input
            type="text"
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              status === 'Absent'
                ? 'Reason for absent (e.g. Sick, personal, uninformed)...'
                : 'Optional remark...'
            }
            className={inputCls}
          />
        </div>
      )}
    </div>
  );
}

export function EditAttendanceView() {
  const { employees } = useHrData();
  const today = getLocalToday();
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [empFilter, setEmpFilter] = useState('');
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 25;

  const staff = useMemo(
    () =>
      employees.filter(
        (e) => e.attendanceEnabled && e.status === 'Active' && (!empFilter || e.id === empFilter)
      ),
    [employees, empFilter]
  );

  const pairs = useMemo(() => {
    const dates = expandDateRange(fromDate, toDate, 62);
    const out: Array<{ date: string; emp: Employee }> = [];
    for (const d of dates) {
      for (const e of staff) {
        out.push({ date: d, emp: e });
      }
    }
    return out;
  }, [fromDate, toDate, staff]);

  const totalPages = Math.max(1, Math.ceil(pairs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const slice = pairs.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Edit attendance
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Correct any day, even if locked on the Attendance screen. Press Save on each row to apply.
        </p>
      </div>

      <div className={`${cardCls} p-4 space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelCls}>Staff member</label>
            <select
              value={empFilter}
              onChange={(e) => {
                setEmpFilter(e.target.value);
                setPage(0);
              }}
              className={inputCls}
            >
              <option value="">All tracked staff</option>
              {employees
                .filter((e) => e.attendanceEnabled)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.code})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>From date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                const v = e.target.value;
                setFromDate(v);
                if (toDate < v) setToDate(v);
                setPage(0);
              }}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>To date</label>
            <input
              type="date"
              value={toDate}
              min={fromDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(0);
              }}
              className={inputCls}
            />
          </div>
        </div>
        <AttendanceLegend />
      </div>

      {slice.length === 0 ? (
        <EmptyState
          title="No records to edit"
          description="Select a different date range or ensure employees have attendance enabled."
        />
      ) : (
        <div className="space-y-3">
          {slice.map(({ date, emp }) => (
            <EditRow key={`${date}_${emp.id}`} date={date} emp={emp} />
          ))}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Showing {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, pairs.length)} of {pairs.length}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className={btnSecondaryCls}
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className={btnSecondaryCls}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
