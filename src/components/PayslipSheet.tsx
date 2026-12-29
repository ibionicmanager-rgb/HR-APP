import {
  amountInWords,
  formatDDMMYYYY,
  formatINR2,
  getCycleForMonth,
  monthLabel,
} from '../lib/dates';
import { getPayslipSummary } from '../lib/hrLogic';
import { CompanySettings, PayrollRow } from '../types/hr';

interface PayslipSheetProps {
  row: PayrollRow;
  settings: CompanySettings;
}

/**
 * Executive corporate Salary Slip preview matching the downloaded A4 PDF layout 1:1.
 * Intentionally excludes Expenses (Basic Salary and Attendance/LOP only).
 */
export function PayslipSheet({ row, settings }: PayslipSheetProps) {
  const cycle = getCycleForMonth(row.cycleMonth, settings.cycleStartDay);
  const slip = getPayslipSummary(row);
  const doj = row.employee.joiningDate ? formatDDMMYYYY(row.employee.joiningDate) : '-';
  const companyName = settings.companyName || 'Company';
  const initials = companyName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const payStatusText =
    row.status === 'Paid'
      ? `Paid${row.paidDate ? ` (${formatDDMMYYYY(row.paidDate)})` : ''}`
      : 'Pending';

  const words = `${slip.netPay < 0 ? 'Minus ' : ''}Rupees ${amountInWords(slip.netPay)} Only`;

  const attendanceCells: Array<{ label: string; value: number; tone?: string }> = [
    { label: 'Present', value: row.presentDays },
    { label: 'Permission', value: row.permissionDays },
    { label: 'Half Day', value: row.halfDays },
    { label: 'Week Off', value: row.weekOffDays },
    { label: 'Holidays', value: row.holidayDays },
    {
      label: 'Absent (LOP)',
      value: slip.absentDays,
      tone: slip.absentDays > 0 ? 'text-rose-800' : 'text-slate-900',
    },
    { label: 'Paid Days', value: row.paidDays, tone: 'text-green-800' },
  ];

  return (
    <div className="bg-white text-slate-900 border border-slate-300 rounded-md overflow-hidden shadow-sm">
      {/* Executive top accent rule */}
      <div className="h-1.5 bg-slate-900" />

      <div className="p-5 sm:p-7 space-y-5">
        {/* Letterhead */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
          <div className="flex items-start gap-3.5 min-w-0">
            {settings.logoDataUrl ? (
              <img
                src={settings.logoDataUrl}
                alt={companyName}
                className="h-11 w-auto max-w-[110px] object-contain shrink-0"
              />
            ) : (
              <div className="h-10 w-10 rounded-md bg-slate-900 text-white flex items-center justify-center text-sm font-bold tracking-tight shrink-0">
                {initials || 'HR'}
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-lg font-bold tracking-tight text-slate-900 leading-tight">
                {companyName}
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                {settings.address || 'Payroll & Human Resources Department'}
              </p>
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <p className="text-xl font-bold tracking-tight text-slate-900 leading-tight">
              Salary Slip
            </p>
            <p className="mt-0.5 text-sm font-semibold text-slate-700">
              {monthLabel(row.cycleMonth)}
            </p>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
              Cycle: {cycle.label}
            </p>
          </div>
        </div>

        {/* Employee & Pay Period Grid */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-slate-300">
            <tbody>
              <tr>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600 w-[19%]">
                  Employee Name
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900 font-medium w-[31%]">
                  {row.employee.name}
                </td>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600 w-[19%]">
                  Employee ID
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900 font-mono tabular-nums w-[31%]">
                  {row.employee.code}
                </td>
              </tr>
              <tr>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600">
                  Designation
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900">
                  {row.employee.role || '-'}
                </td>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600">
                  Department
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900">
                  {row.employee.dept || '-'}
                </td>
              </tr>
              <tr>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600">
                  Date of Joining
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900 font-mono tabular-nums">
                  {doj}
                </td>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600">
                  Pay Period
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900 font-mono tabular-nums">
                  {cycle.label}
                </td>
              </tr>
              <tr>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600">
                  Days in Cycle
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900 font-mono tabular-nums">
                  {row.daysInCycle} days
                </td>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600">
                  Paid Days
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900 font-mono tabular-nums font-semibold">
                  {row.paidDays} days
                </td>
              </tr>
              <tr>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600">
                  Payment Status
                </th>
                <td
                  className={`border border-slate-300 px-3 py-2 font-semibold ${
                    row.status === 'Paid' ? 'text-green-800' : 'text-amber-800'
                  }`}
                >
                  {payStatusText}
                </td>
                <th className="bg-slate-50 border border-slate-300 px-3 py-2 text-left font-semibold text-slate-600">
                  Payment Mode
                </th>
                <td className="border border-slate-300 px-3 py-2 text-slate-900">
                  {row.status === 'Paid' ? row.paymentMode || '-' : '-'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Attendance Summary */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-600">Attendance Summary</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-50">
                  {attendanceCells.map((cell) => (
                    <th
                      key={cell.label}
                      className="border border-slate-300 px-2 py-2 text-center font-semibold text-slate-600 whitespace-nowrap"
                    >
                      {cell.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {attendanceCells.map((cell) => (
                    <td
                      key={cell.label}
                      className={`border border-slate-300 px-2 py-2 text-center font-mono tabular-nums font-bold text-sm ${
                        cell.tone || 'text-slate-900'
                      }`}
                    >
                      {cell.value}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Salary Breakdown (Earnings & Deductions — Expenses excluded) */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-600">Salary Breakdown (in INR)</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-[13px] border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="border border-slate-700 px-3 py-2.5 text-left font-semibold w-[32%]">
                    Earnings
                  </th>
                  <th className="border border-slate-700 px-3 py-2.5 text-right font-semibold w-[18%]">
                    Amount (INR)
                  </th>
                  <th className="border border-slate-700 px-3 py-2.5 text-left font-semibold w-[32%]">
                    Deductions
                  </th>
                  <th className="border border-slate-700 px-3 py-2.5 text-right font-semibold w-[18%]">
                    Amount (INR)
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 px-3 py-3 text-slate-800">
                    Basic Salary
                  </td>
                  <td className="border border-slate-300 px-3 py-3 text-right font-mono tabular-nums text-slate-900">
                    {formatINR2(slip.basicSalary)}
                  </td>
                  <td className="border border-slate-300 px-3 py-3 text-slate-800">
                    Loss of Pay (Absent · {slip.absentDays} {slip.absentDays === 1 ? 'day' : 'days'})
                  </td>
                  <td
                    className={`border border-slate-300 px-3 py-3 text-right font-mono tabular-nums ${
                      slip.absentCut > 0 ? 'text-rose-800' : 'text-slate-900'
                    }`}
                  >
                    {formatINR2(slip.absentCut)}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <td className="border border-slate-300 px-3 py-2.5">Gross Earnings</td>
                  <td className="border border-slate-300 px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatINR2(slip.grossEarnings)}
                  </td>
                  <td className="border border-slate-300 px-3 py-2.5">Total Deductions</td>
                  <td className="border border-slate-300 px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatINR2(slip.totalDeductions)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Net Payable Band + Amount in Words */}
        <div className="rounded-sm overflow-hidden border border-slate-300">
          <div className="bg-slate-900 text-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold tracking-tight">Net Payable</p>
              <p className="text-[11px] text-slate-300">Gross Earnings less Loss of Pay</p>
            </div>
            <p className="text-xl font-bold font-mono tabular-nums tracking-tight">
              INR {formatINR2(slip.netPay)}
            </p>
          </div>
          <div className="bg-slate-50 px-4 py-2.5 text-xs text-slate-700 flex flex-wrap gap-1.5">
            <span className="font-semibold text-slate-600">Amount in Words:</span>
            <span className="italic text-slate-900">{words}</span>
          </div>
        </div>

        {/* Disbursement reference + Authorized Signatory */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <div className="text-[11px] text-slate-600 space-y-0.5">
            {(row.paidDate || row.reference) && (
              <p className="font-mono tabular-nums">
                {row.paidDate ? `Disbursed: ${formatDDMMYYYY(row.paidDate)}` : ''}
                {row.paidDate && row.reference ? ' · ' : ''}
                {row.reference ? `Ref: ${row.reference}` : ''}
              </p>
            )}
            <p className="text-slate-500">
              Note: Calculated from Basic Salary and Attendance only (Expenses excluded).
            </p>
          </div>

          <div className="sm:text-right sm:min-w-[180px]">
            <div className="border-t border-slate-300 pt-1.5">
              <p className="text-xs font-bold text-slate-900">
                {settings.signatory || 'Authorized Signatory'}
              </p>
              <p className="text-[11px] text-slate-500">{companyName}</p>
            </div>
          </div>
        </div>

        {/* Corporate Footer */}
        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500">
          <span>
            Computer-generated salary slip issued by {companyName}. No physical signature is required.
          </span>
          <span>Confidential · Page 1 of 1</span>
        </div>
      </div>
    </div>
  );
}
