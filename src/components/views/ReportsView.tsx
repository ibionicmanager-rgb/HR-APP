import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useHrData } from '../../contexts/HrDataContext';
import {
  formatDDMMYYYY,
  formatDuration,
  formatINR,
  formatPermissionRange,
  getCurrentCycleMonth,
  getCycleForMonth,
  getDayShort,
} from '../../lib/dates';
import {
  computePayrollForCycle,
  resolveDayDisplayStatus,
} from '../../lib/hrLogic';
import { exportReportExcel, exportReportPdf } from '../../lib/exports';
import { CandidateStage } from '../../types/hr';
import {
  AttendanceLegend,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  getAttendanceCellClass,
  inputCls,
  labelCls,
  useToast,
} from '../UiPrimitives';

type ReportKind = 'sheet' | 'emp' | 'leave' | 'att' | 'pay' | 'exp' | 'rec';

const REPORT_LABELS: Record<ReportKind, string> = {
  sheet: 'Monthly attendance sheet',
  emp: 'Employee list',
  leave: 'Leave report',
  att: 'Attendance summary',
  pay: 'Salary details',
  exp: 'Staff expenses',
  rec: 'Hiring pipeline',
};

const STAGES: CandidateStage[] = ['Applied', 'Interview', 'Offer', 'Hired', 'Rejected'];

export function ReportsView() {
  const {
    settings,
    employees,
    attendanceMap,
    holidaysMap,
    leaves,
    expenses,
    payrollRecordsMap,
    candidates,
  } = useHrData();
  const { showToast } = useToast();

  const [kind, setKind] = useState<ReportKind>('sheet');
  const [deptFilter, setDeptFilter] = useState('');
  const [cycleMonth, setCycleMonth] = useState(() =>
    getCurrentCycleMonth(settings.cycleStartDay)
  );

  const depts = useMemo(
    () => Array.from(new Set(employees.map((e) => e.dept).filter(Boolean))).sort(),
    [employees]
  );

  const cycle = useMemo(
    () => getCycleForMonth(cycleMonth, settings.cycleStartDay),
    [cycleMonth, settings.cycleStartDay]
  );

  const reportData = useMemo(() => {
    const filteredEmps = employees.filter((e) => !deptFilter || e.dept === deptFilter);
    const trackedEmps = filteredEmps.filter((e) => e.attendanceEnabled);
    const empIds = new Set(filteredEmps.map((e) => e.id));

    if (kind === 'sheet') {
      const headers = ['DATE', ...trackedEmps.map((e) => `${e.name} (${e.code})`)];
      const rows: Array<Array<string | number>> = [];
      const cellKeys: Array<Array<string>> = [];

      const present = trackedEmps.map(() => 0);
      const absent = trackedEmps.map(() => 0);
      const weekOff = trackedEmps.map(() => 0);
      const holiday = trackedEmps.map(() => 0);
      const pending = trackedEmps.map(() => 0);

      for (const d of cycle.dates) {
        const row: Array<string | number> = [`${formatDDMMYYYY(d)} ${getDayShort(d)}`];
        const keys: string[] = ['none'];

        trackedEmps.forEach((emp, j) => {
          const resolved = resolveDayDisplayStatus(d, emp.id, attendanceMap, holidaysMap, leaves);
          const rec = resolved.record;
          const dur = formatDuration(rec?.workedMinutes);
          const perm = formatPermissionRange(rec?.permFrom, rec?.permTo);
          let text = '-';

          if (resolved.key === 'holiday') {
            holiday[j] += 1;
            text = resolved.label;
          } else if (resolved.key === 'week-off-pending' || resolved.key === 'absent-pending') {
            pending[j] += 1;
            text = resolved.label;
          } else if (resolved.key === 'absent') {
            absent[j] += 1;
            text = 'Absent';
          } else if (resolved.key === 'week-off') {
            weekOff[j] += 1;
            text = 'Week off';
          } else if (resolved.key === 'permission') {
            present[j] += 1;
            text = `Perm${dur ? ` ${dur}` : ''}${perm ? ` (${perm})` : ''}`;
          } else if (resolved.key === 'present' || resolved.key === 'out-pending' || resolved.key === 'half-day') {
            present[j] += 1;
            text = `${dur || 'P'}${resolved.key === 'half-day' ? ' (half)' : ''}${resolved.key === 'out-pending' ? ' (OUT pending)' : ''}${perm ? ` Perm ${perm}` : ''}`;
          }

          row.push(text);
          keys.push(resolved.key);
        });

        rows.push(row);
        cellKeys.push(keys);
      }

      const addSumRow = (label: string, vals: number[]) => {
        rows.push([label, ...vals]);
        cellKeys.push(['summary', ...vals.map(() => 'summary')]);
      };
      addSumRow('PRESENT / PERM', present);
      addSumRow('ABSENT', absent);
      addSumRow('WEEK OFF', weekOff);
      addSumRow('HOLIDAY', holiday);
      addSumRow('PENDING LEAVE', pending);
      addSumRow(
        'TOTAL MARKED',
        present.map((p, j) => p + absent[j] + weekOff[j] + holiday[j])
      );

      return { headers, rows, cellKeys };
    }

    if (kind === 'emp') {
      return {
        headers: ['ID', 'Name', 'Role', 'Dept', 'Email', 'Salary (INR)', 'Status'],
        rows: filteredEmps.map((e) => [
          e.code,
          e.name,
          e.role,
          e.dept,
          e.email || '-',
          e.salary,
          e.status,
        ]),
        cellKeys: [],
      };
    }

    if (kind === 'leave') {
      const list = leaves.filter(
        (l) => empIds.has(l.employeeId) && l.fromDate <= cycle.endDate && l.toDate >= cycle.startDate
      );
      return {
        headers: ['Name', 'Dept', 'Type', 'From', 'To', 'Days', 'Status'],
        rows: list.map((l) => [
          l.employeeName,
          l.dept,
          l.type,
          formatDDMMYYYY(l.fromDate),
          formatDDMMYYYY(l.toDate),
          l.days,
          l.status,
        ]),
        cellKeys: [],
      };
    }

    if (kind === 'att') {
      return {
        headers: ['Name', 'Dept', 'Present', 'Permission', 'Absent', 'Half day', 'Week off', 'Holiday', 'Worked (hrs)', 'Late (hrs)'],
        rows: trackedEmps.map((emp) => {
          let pr = 0;
          let pm = 0;
          let ab = 0;
          let hd = 0;
          let wo = 0;
          let hol = 0;
          let workedMin = 0;
          let lateMin = 0;
          for (const d of cycle.dates) {
            const rec = attendanceMap.get(`${d}_${emp.id}`);
            if (rec) {
              workedMin += rec.workedMinutes || 0;
              lateMin += rec.lateMinutes || 0;
              if (rec.status === 'Present') pr += 1;
              else if (rec.status === 'Permission') pm += 1;
              else if (rec.status === 'Absent') ab += 1;
              else if (rec.status === 'Half day') hd += 1;
              else if (rec.status === 'Week off') wo += 1;
              else if (rec.status === 'Public Holiday') hol += 1;
            } else if (holidaysMap.has(d)) {
              hol += 1;
            }
          }
          return [
            emp.name,
            emp.dept,
            pr,
            pm,
            ab,
            hd,
            wo,
            hol,
            formatDuration(workedMin) || '0:00',
            formatDuration(lateMin) || '0:00',
          ];
        }),
        cellKeys: [],
      };
    }

    if (kind === 'pay') {
      const pRows = computePayrollForCycle(
        cycleMonth,
        settings.cycleStartDay,
        filteredEmps,
        attendanceMap,
        expenses,
        payrollRecordsMap,
        holidaysMap
      );
      return {
        headers: [
          'ID',
          'Name',
          'Dept',
          'Basic',
          'Bonus/Allw',
          'Absent days',
          'Absent cut',
          'Advance',
          'Purchase',
          'Other ded',
          'Prev. bal',
          'Net',
          'Carry to next',
          'Status',
        ],
        rows: pRows.map((r) => [
          r.employee.code,
          r.employee.name,
          r.employee.dept,
          Math.round(r.basicSalary),
          Math.round(r.bonus + r.allowance),
          r.absentDays,
          Math.round(r.absentCut),
          Math.round(r.advance),
          Math.round(r.purchase),
          Math.round(r.otherDeduction),
          Math.round(r.carriedForwardIn),
          Math.round(r.netPay),
          Math.round(r.carriedForwardOut),
          r.status,
        ]),
        cellKeys: [],
      };
    }

    if (kind === 'exp') {
      const list = expenses
        .filter(
          (x) =>
            empIds.has(x.employeeId) &&
            x.date >= cycle.startDate &&
            x.date <= cycle.endDate
        )
        .sort((a, b) => a.date.localeCompare(b.date));
      return {
        headers: ['Date', 'Name', 'Dept', 'Type', 'Details', 'Amount'],
        rows: list.map((x) => [
          formatDDMMYYYY(x.date),
          x.employeeName,
          x.dept,
          x.type,
          x.note || '-',
          x.amount,
        ]),
        cellKeys: [],
      };
    }

    return {
      headers: ['Stage', 'Count'],
      rows: STAGES.map((s) => [s, candidates.filter((c) => c.stage === s).length]),
      cellKeys: [],
    };
  }, [
    kind,
    deptFilter,
    cycleMonth,
    cycle,
    settings.cycleStartDay,
    employees,
    attendanceMap,
    holidaysMap,
    leaves,
    expenses,
    payrollRecordsMap,
    candidates,
  ]);

  const handleDownloadPdf = () => {
    if (reportData.rows.length === 0) {
      showToast('Nothing to export.', 'warning');
      return;
    }
    const title = `${settings.companyName || 'iBionic HR'} | ${REPORT_LABELS[kind]} | ${cycle.label}`;
    exportReportPdf(
      title,
      reportData.headers,
      reportData.rows,
      `report-${kind}-${cycleMonth}`,
      settings
    );
    showToast('PDF report downloaded.', 'success');
  };

  const handleDownloadExcel = () => {
    if (reportData.rows.length === 0) {
      showToast('Nothing to export.', 'warning');
      return;
    }
    exportReportExcel(
      reportData.headers,
      reportData.rows,
      `report-${kind}-${cycleMonth}`,
      REPORT_LABELS[kind]
    );
    showToast('Excel report downloaded.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Reports
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cycle: {cycle.label} · Direct browser PDF & Excel exports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleDownloadPdf} className={btnPrimaryCls}>
            <Download className="w-4 h-4" /> PDF
          </button>
          <button type="button" onClick={handleDownloadExcel} className={btnSecondaryCls}>
            <Download className="w-4 h-4" /> Excel
          </button>
        </div>
      </div>

      <div className={`${cardCls} p-4 grid grid-cols-1 sm:grid-cols-3 gap-3`}>
        <div>
          <label className={labelCls}>Report type</label>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as ReportKind)}
            className={inputCls}
          >
            {(Object.keys(REPORT_LABELS) as ReportKind[]).map((k) => (
              <option key={k} value={k}>
                {REPORT_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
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
        <div>
          <label className={labelCls}>Salary cycle month</label>
          <input
            type="month"
            value={cycleMonth}
            onChange={(e) => e.target.value && setCycleMonth(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>

      {kind === 'sheet' && <AttendanceLegend />}

      <div className={`${cardCls} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-left font-medium text-slate-600 dark:text-slate-400">
                {reportData.headers.map((h, i) => (
                  <th
                    key={`${h}-${i}`}
                    className={`px-3 py-2.5 whitespace-nowrap ${
                      i === 0 ? 'sticky left-0 bg-slate-50 dark:bg-slate-950 z-10' : ''
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {reportData.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportData.headers.length}
                    className="px-4 py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    No data available for this selection.
                  </td>
                </tr>
              ) : (
                reportData.rows.map((row, ri) => {
                  const rowKeys = reportData.cellKeys[ri] || [];
                  const isSummary = rowKeys[0] === 'summary';
                  return (
                    <tr
                      key={ri}
                      className={
                        isSummary
                          ? 'bg-slate-50 dark:bg-slate-950/70 font-semibold'
                          : 'hover:bg-slate-50/40 dark:hover:bg-slate-800/30'
                      }
                    >
                      {row.map((cell, ci) => {
                        const cellKey = rowKeys[ci] as
                          | 'present'
                          | 'out-pending'
                          | 'permission'
                          | 'half-day'
                          | 'absent'
                          | 'absent-pending'
                          | 'week-off'
                          | 'week-off-pending'
                          | 'holiday'
                          | 'none'
                          | 'summary'
                          | undefined;
                        const colored =
                          kind === 'sheet' && cellKey && cellKey !== 'summary' && ci > 0
                            ? getAttendanceCellClass(cellKey)
                            : '';
                        const stickyFirst =
                          ci === 0
                            ? 'sticky left-0 bg-white dark:bg-slate-900 z-10 font-medium text-slate-900 dark:text-slate-100'
                            : '';
                        const displayVal =
                          typeof cell === 'number' &&
                          (kind === 'pay' || kind === 'exp' || kind === 'emp') &&
                          ci >= 3
                            ? formatINR(cell)
                            : String(cell);
                        return (
                          <td
                            key={ci}
                            className={`px-3 py-2 whitespace-nowrap tabular-nums font-mono ${stickyFirst} ${colored}`}
                          >
                            {displayVal}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
