import React, { useMemo, useState } from 'react';
import { Copy, Download, FileText, Mail } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import {
  formatDDMMYYYY,
  formatINR,
  formatINR2,
  getCurrentCycleMonth,
  getCycleForMonth,
  getLocalToday,
  monthLabel,
} from '../../lib/dates';
import {
  buildPayslipSummaryText,
  computePayrollForCycle,
  isValidEmail,
} from '../../lib/hrLogic';
import { downloadPayslipPdf } from '../../lib/exports';
import { PaymentMode, PayrollRow } from '../../types/hr';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  inputCls,
  labelCls,
  Modal,
  useToast,
} from '../UiPrimitives';

export function PayrollView() {
  const { isAdmin } = useAuth();
  const {
    settings,
    employees,
    attendanceMap,
    expenses,
    payrollRecordsMap,
    holidaysMap,
    savePayrollStatus,
  } = useHrData();
  const { showToast } = useToast();

  const [cycleMonth, setCycleMonth] = useState(() =>
    getCurrentCycleMonth(settings.cycleStartDay)
  );
  const [payingRow, setPayingRow] = useState<PayrollRow | null>(null);
  const [paidDate, setPaidDate] = useState(getLocalToday());
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Bank Transfer');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);

  const [previewRow, setPreviewRow] = useState<PayrollRow | null>(null);

  const cycle = useMemo(
    () => getCycleForMonth(cycleMonth, settings.cycleStartDay),
    [cycleMonth, settings.cycleStartDay]
  );

  const rows = useMemo(
    () =>
      computePayrollForCycle(
        cycleMonth,
        settings.cycleStartDay,
        employees,
        attendanceMap,
        expenses,
        payrollRecordsMap,
        holidaysMap
      ),
    [
      cycleMonth,
      settings.cycleStartDay,
      employees,
      attendanceMap,
      expenses,
      payrollRecordsMap,
      holidaysMap,
    ]
  );

  const summary = useMemo(() => {
    let gross = 0;
    let ded = 0;
    let paid = 0;
    let pending = 0;
    for (const r of rows) {
      gross += r.totalEarnings;
      ded += r.totalDeductions;
      if (r.status === 'Paid') paid += r.netPay;
      else pending += r.netPay;
    }
    return { gross, ded, paid, pending, net: gross - ded };
  }, [rows]);

  const openMarkPaid = (row: PayrollRow) => {
    setPayingRow(row);
    setPaidDate(row.paidDate || getLocalToday());
    setPaymentMode(row.paymentMode || 'Bank Transfer');
    setReference(row.reference || '');
  };

  const confirmMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingRow) return;
    setSaving(true);
    try {
      await savePayrollStatus({
        cycleMonth,
        employee: payingRow.employee,
        status: 'Paid',
        paidDate,
        paymentMode,
        reference,
      });
      showToast(`Marked ${payingRow.employee.name} as Paid.`, 'success');
      setPayingRow(null);
    } catch {
      showToast('Could not update payment status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const markPending = async (row: PayrollRow) => {
    try {
      await savePayrollStatus({
        cycleMonth,
        employee: row.employee,
        status: 'Pending',
      });
      showToast(`Marked ${row.employee.name} as Pending.`, 'info');
    } catch {
      showToast('Could not update payment status.', 'error');
    }
  };

  const handleCopySummary = async (row: PayrollRow) => {
    const text = buildPayslipSummaryText(row, settings, cycle.label);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Payslip summary copied for WhatsApp / email.', 'success');
    } catch {
      showToast('Could not access clipboard.', 'error');
    }
  };

  const handleMailto = (row: PayrollRow) => {
    if (!isValidEmail(row.employee.email)) {
      showToast('Add a valid email address in Employees first.', 'warning');
      return;
    }
    const sub = encodeURIComponent(
      `Payslip - ${monthLabel(cycleMonth)} - ${settings.companyName || 'Company'}`
    );
    const body = encodeURIComponent(buildPayslipSummaryText(row, settings, cycle.label));
    window.location.href = `mailto:${row.employee.email}?subject=${sub}&body=${body}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Payroll
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cycle: {cycle.label} ({cycle.dates.length} days) · Net payable matches Payslip PDF 100%.
          </p>
        </div>
        <div className="w-full sm:w-48">
          <input
            type="month"
            value={cycleMonth}
            onChange={(e) => e.target.value && setCycleMonth(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>

      {/* Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500 dark:text-slate-400">Gross earnings</p>
          <p className="mt-1 text-xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
            ₹{formatINR(summary.gross)}
          </p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500 dark:text-slate-400">Total deductions</p>
          <p className="mt-1 text-xl font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
            - ₹{formatINR(summary.ded)}
          </p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending payout</p>
          <p className="mt-1 text-xl font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
            ₹{formatINR(summary.pending)}
          </p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500 dark:text-slate-400">Paid</p>
          <p className="mt-1 text-xl font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
            ₹{formatINR(summary.paid)}
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No employees in payroll"
          description="Add employees first to compute salaries, absent cuts, advances, purchases, and net payouts."
        />
      ) : (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 whitespace-nowrap">Employee</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Basic</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Bonus/Allw</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Absent cut</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Adv/Pur/Ded</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Net payable</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.employee.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {r.employee.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {r.employee.code} · {r.paidDays}/{r.daysInCycle} d
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      ₹{formatINR(r.basicSalary)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {r.bonus + r.allowance > 0 ? `+ ₹${formatINR(r.bonus + r.allowance)}` : '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      {r.absentDays > 0 ? `- ₹${formatINR(r.absentCut)} (${r.absentDays}d)` : '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      {r.advance + r.purchase + r.otherDeduction > 0
                        ? `- ₹${formatINR(r.advance + r.purchase + r.otherDeduction)}`
                        : '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      ₹{formatINR(r.netPay)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p
                        className={`text-xs font-semibold ${
                          r.status === 'Paid'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {r.status}
                      </p>
                      {r.status === 'Paid' && r.paidDate && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {formatDDMMYYYY(r.paidDate)}
                          {r.paymentMode ? ` · ${r.paymentMode}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {isAdmin &&
                          (r.status === 'Paid' ? (
                            <button
                              type="button"
                              onClick={() => markPending(r)}
                              className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              Mark pending
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openMarkPaid(r)}
                              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
                            >
                              Mark paid
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={() => setPreviewRow(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <FileText className="w-3.5 h-3.5" /> Payslip
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Mark Paid Modal */}
      <Modal
        open={Boolean(payingRow)}
        title={`Record payment — ${payingRow?.employee.name || ''}`}
        onClose={() => setPayingRow(null)}
        maxWidth="max-w-md"
      >
        {payingRow && (
          <form onSubmit={confirmMarkPaid} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-600 dark:text-slate-400">Net payable</span>
              <span className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                ₹{formatINR2(payingRow.netPay)}
              </span>
            </div>
            <div>
              <label className={labelCls}>Payment date</label>
              <input
                type="date"
                required
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Payment mode</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className={inputCls}
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Transaction reference (optional)</label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="UTR / Cheque no."
                className={inputCls}
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPayingRow(null)}
                className={btnSecondaryCls}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className={btnPrimaryCls}>
                {saving ? 'Saving...' : 'Confirm paid'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Payslip Preview Modal */}
      <Modal
        open={Boolean(previewRow)}
        title={`Payslip — ${previewRow?.employee.name || ''} (${monthLabel(cycleMonth)})`}
        onClose={() => setPreviewRow(null)}
        maxWidth="max-w-lg"
      >
        {previewRow && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {settings.companyName || 'Company'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {cycle.label} · {previewRow.employee.code}
                </p>
              </div>
              <span
                className={`text-xs font-semibold ${
                  previewRow.status === 'Paid'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {previewRow.status}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Earnings
                </p>
                <div className="flex justify-between">
                  <span>Basic salary</span>
                  <span className="font-mono tabular-nums">₹{formatINR2(previewRow.basicSalary)}</span>
                </div>
                {previewRow.bonus > 0 && (
                  <div className="flex justify-between">
                    <span>Bonus</span>
                    <span className="font-mono tabular-nums">₹{formatINR2(previewRow.bonus)}</span>
                  </div>
                )}
                {previewRow.allowance > 0 && (
                  <div className="flex justify-between">
                    <span>Allowance</span>
                    <span className="font-mono tabular-nums">₹{formatINR2(previewRow.allowance)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800 font-semibold">
                  <span>Total earnings</span>
                  <span className="font-mono tabular-nums">₹{formatINR2(previewRow.totalEarnings)}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Deductions
                </p>
                <div className="flex justify-between">
                  <span>Absent ({previewRow.absentDays} d)</span>
                  <span className="font-mono tabular-nums">₹{formatINR2(previewRow.absentCut)}</span>
                </div>
                {previewRow.advance > 0 && (
                  <div className="flex justify-between">
                    <span>Salary advance</span>
                    <span className="font-mono tabular-nums">₹{formatINR2(previewRow.advance)}</span>
                  </div>
                )}
                {previewRow.purchase > 0 && (
                  <div className="flex justify-between">
                    <span>Staff purchases</span>
                    <span className="font-mono tabular-nums">₹{formatINR2(previewRow.purchase)}</span>
                  </div>
                )}
                {previewRow.otherDeduction > 0 && (
                  <div className="flex justify-between">
                    <span>Other deductions</span>
                    <span className="font-mono tabular-nums">₹{formatINR2(previewRow.otherDeduction)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800 font-semibold">
                  <span>Total deductions</span>
                  <span className="font-mono tabular-nums">₹{formatINR2(previewRow.totalDeductions)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between px-4 py-3 rounded-lg bg-blue-700 text-white">
              <span className="font-semibold">Net payable</span>
              <span className="font-mono tabular-nums text-lg font-semibold">
                ₹{formatINR2(previewRow.netPay)}
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  downloadPayslipPdf(previewRow, settings);
                  showToast('Payslip PDF downloaded.', 'success');
                }}
                className={btnPrimaryCls}
              >
                <Download className="w-4 h-4" /> Download PDF
              </button>
              <button
                type="button"
                onClick={() => handleCopySummary(previewRow)}
                className={btnSecondaryCls}
              >
                <Copy className="w-4 h-4" /> Copy for WhatsApp
              </button>
              <button
                type="button"
                onClick={() => handleMailto(previewRow)}
                className={btnSecondaryCls}
              >
                <Mail className="w-4 h-4" /> Open email
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
