import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import {
  formatDDMMYYYY,
  formatINR,
  getCurrentCycleMonth,
  getCycleForMonth,
  getLocalToday,
} from '../../lib/dates';
import { ExpenseEntry, ExpenseType } from '../../types/hr';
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

const EXPENSE_TYPES: Array<{ value: ExpenseType; label: string; sign: '+' | '-' }> = [
  { value: 'Advance', label: 'Salary advance', sign: '-' },
  { value: 'Purchase', label: 'Staff purchase', sign: '-' },
  { value: 'Deduction', label: 'Other deduction', sign: '-' },
  { value: 'Bonus', label: 'Bonus / Overtime', sign: '+' },
  { value: 'Allowance', label: 'Allowance', sign: '+' },
];

export function ExpensesView() {
  const { isManager } = useAuth();
  const { settings, employees, expenses, saveExpense, deleteExpense } = useHrData();
  const { showToast } = useToast();

  const [cycleFilter, setCycleFilter] = useState(() =>
    getCurrentCycleMonth(settings.cycleStartDay)
  );
  const [showAllCycles, setShowAllCycles] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'' | ExpenseType>('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseEntry | null>(null);

  const [empId, setEmpId] = useState('');
  const [type, setType] = useState<ExpenseType>('Advance');
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getLocalToday());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!empId && employees.length > 0) setEmpId(employees[0].id);
  }, [employees, empId]);

  const cycle = useMemo(
    () => getCycleForMonth(cycleFilter, settings.cycleStartDay),
    [cycleFilter, settings.cycleStartDay]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((x) => {
      if (!showAllCycles && (x.date < cycle.startDate || x.date > cycle.endDate)) return false;
      if (typeFilter && x.type !== typeFilter) return false;
      if (q) {
        return (
          x.employeeName.toLowerCase().includes(q) ||
          x.type.toLowerCase().includes(q) ||
          (x.note || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [expenses, showAllCycles, cycle, typeFilter, search]);

  const totals = useMemo(() => {
    let deductions = 0;
    let additions = 0;
    for (const x of filtered) {
      if (x.type === 'Bonus' || x.type === 'Allowance') additions += x.amount;
      else deductions += x.amount;
    }
    return { deductions, additions };
  }, [filtered]);

  const openAdd = () => {
    setEditing(null);
    setEmpId(employees[0]?.id || '');
    setType('Advance');
    setNote('');
    setAmount('');
    setDate(getLocalToday());
    setModalOpen(true);
  };

  const openEdit = (x: ExpenseEntry) => {
    setEditing(x);
    setEmpId(x.employeeId);
    setType(x.type);
    setNote(x.note || '');
    setAmount(String(x.amount));
    setDate(x.date);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((em) => em.id === empId);
    if (!emp) {
      showToast('Select an employee.', 'warning');
      return;
    }
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      showToast('Enter a valid amount greater than 0.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveExpense({ employee: emp, type, note, amount: amt, date }, editing?.id);
      showToast(editing ? 'Entry updated.' : 'Entry added.', 'success');
      setModalOpen(false);
    } catch {
      showToast('Could not save entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Expenses & adjustments
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Deductions: ₹{formatINR(totals.deductions)} · Additions (Bonus/Allowance): ₹{formatINR(totals.additions)}
          </p>
        </div>
        {isManager && employees.length > 0 && (
          <button type="button" onClick={openAdd} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" /> Add entry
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
            placeholder="Search staff or item..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as '' | ExpenseType)}
          className={inputCls}
        >
          <option value="">All types</option>
          {EXPENSE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <input
          type="month"
          disabled={showAllCycles}
          value={cycleFilter}
          onChange={(e) => e.target.value && setCycleFilter(e.target.value)}
          className={inputCls}
        />
        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer px-1">
          <input
            type="checkbox"
            checked={showAllCycles}
            onChange={(e) => setShowAllCycles(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-700"
          />
          <span>Show all cycles</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No adjustments in this view"
          description={
            showAllCycles
              ? 'Record salary advances, staff purchases, bonuses, allowances, or deductions to automatically sync with Payroll and Payslips.'
              : `No entries recorded for cycle ${cycle.label}.`
          }
          actionLabel={isManager && employees.length > 0 ? 'Add entry' : undefined}
          onAction={isManager && employees.length > 0 ? openAdd : undefined}
        />
      ) : (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 whitespace-nowrap">Date</th>
                  <th className="px-4 py-3 whitespace-nowrap">Employee</th>
                  <th className="px-4 py-3 whitespace-nowrap">Type</th>
                  <th className="px-4 py-3 whitespace-nowrap">Details</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Amount</th>
                  {isManager && (
                    <th className="px-4 py-3 whitespace-nowrap text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map((x) => {
                  const isAdd = x.type === 'Bonus' || x.type === 'Allowance';
                  return (
                    <tr key={x.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatDDMMYYYY(x.date)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {x.employeeName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{x.dept}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-slate-700 dark:text-slate-300">
                        {EXPENSE_TYPES.find((t) => t.value === x.type)?.label || x.type}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                        {x.note || '-'}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          isAdd
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {isAdd ? '+' : '-'} ₹{formatINR(x.amount)}
                      </td>
                      {isManager && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(x)}
                              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              aria-label="Edit entry"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(x)}
                              className={btnDangerGhostCls}
                              aria-label="Delete entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      <Modal
        open={modalOpen}
        title={editing ? 'Edit entry' : 'Add payroll adjustment'}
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
            <label className={labelCls}>Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ExpenseType)}
              className={inputCls}
            >
              {EXPENSE_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label} ({t.sign === '+' ? 'Added to salary' : 'Deducted from salary'})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Amount (₹)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Item / Note</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Festival bonus, canteen bill, mid-month advance"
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
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Add entry'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this entry?"
        description="Payroll and payslip totals will automatically recalculate."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteExpense(deleteTarget.id);
            showToast('Entry deleted.', 'info');
          } catch {
            showToast('Could not delete entry.', 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
