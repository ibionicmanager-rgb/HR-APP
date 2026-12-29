import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import { formatDDMMYYYY, getDayShort, getLocalToday } from '../../lib/dates';
import { Holiday, HolidayType } from '../../types/hr';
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

export function HolidaysView() {
  const { isAdmin } = useAuth();
  const { holidays, saveHoliday, deleteHoliday } = useHrData();
  const { showToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Holiday | null>(null);

  const [date, setDate] = useState(getLocalToday());
  const [name, setName] = useState('');
  const [type, setType] = useState<HolidayType>('Public Holiday');
  const [saving, setSaving] = useState(false);

  const openAdd = () => {
    setEditing(null);
    setDate(getLocalToday());
    setName('');
    setType('Public Holiday');
    setModalOpen(true);
  };

  const openEdit = (h: Holiday) => {
    setEditing(h);
    setDate(h.date);
    setName(h.name);
    setType(h.type);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !name.trim()) {
      showToast('Enter both date and holiday name.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveHoliday({ date, name: name.trim(), type }, editing?.id);
      showToast(editing ? 'Holiday updated.' : 'Holiday added.', 'success');
      setModalOpen(false);
    } catch {
      showToast('Could not save holiday.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Holidays
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Paid public and company holidays. Exempt from monthly week-off limits and salary deductions.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={openAdd} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" /> Add holiday
          </button>
        )}
      </div>

      {holidays.length === 0 ? (
        <EmptyState
          title="No holidays added yet"
          description="Add public festivals or company off days so they appear in attendance sheets and payroll without deducting from week-off limits."
          actionLabel={isAdmin ? 'Add holiday' : undefined}
          onAction={isAdmin ? openAdd : undefined}
        />
      ) : (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 whitespace-nowrap">Date</th>
                  <th className="px-4 py-3 whitespace-nowrap">Day</th>
                  <th className="px-4 py-3 whitespace-nowrap">Occasion</th>
                  <th className="px-4 py-3 whitespace-nowrap">Type</th>
                  {isAdmin && (
                    <th className="px-4 py-3 whitespace-nowrap text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {holidays.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {formatDDMMYYYY(h.date)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {getDayShort(h.date)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {h.name}
                    </td>
                    <td className="px-4 py-3 text-xs text-purple-800 dark:text-purple-300 font-medium whitespace-nowrap">
                      {h.type}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(h)}
                            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                            aria-label="Edit holiday"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(h)}
                            className={btnDangerGhostCls}
                            aria-label="Delete holiday"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit holiday' : 'Add holiday'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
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
          <div>
            <label className={labelCls}>Occasion / Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Pongal, Independence Day"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as HolidayType)}
              className={inputCls}
            >
              <option value="Public Holiday">Public Holiday</option>
              <option value="Company Holiday">Company Holiday</option>
            </select>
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
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Add holiday'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name || 'holiday'}?`}
        description="This removes the paid holiday from the calendar."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteHoliday(deleteTarget.id);
            showToast('Holiday deleted.', 'info');
          } catch {
            showToast('Could not delete holiday.', 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
