import React, { useMemo, useState } from 'react';
import { Calendar, Plus, Trash2 } from 'lucide-react';
import { useHrData } from '../../../contexts/HrDataContext';
import { formatDDMMYYYY, getLocalToday } from '../../../lib/dates';
import { isValidEmail } from '../../../lib/hrLogic';
import { TaskPriority, TaskRecord } from '../../../types/hr';
import {
  btnDangerGhostCls,
  btnPrimaryCls,
  cardCls,
  ConfirmDialog,
  InitialsAvatar,
  inputCls,
  labelCls,
  useToast,
} from '../../UiPrimitives';
import { TaskDetailModal, TaskPriorityBadge, TaskStatusBadge } from './TaskShared';
import { TASK_PRIORITY_LIST } from './taskUtils';

export function AssignTaskView() {
  const { employees, tasks, assignTask, deleteTask } = useHrData();
  const { showToast } = useToast();

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'Active'),
    [employees]
  );

  const [empId, setEmpId] = useState(activeEmployees[0]?.id || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [dueDate, setDueDate] = useState(getLocalToday());
  const [saving, setSaving] = useState(false);

  const [detailTask, setDetailTask] = useState<TaskRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskRecord | null>(null);

  const selectedEmp =
    activeEmployees.find((e) => e.id === empId) || activeEmployees[0] || null;

  const recentTasks = useMemo(() => tasks.slice(0, 10), [tasks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp) {
      showToast('Add an active employee first.', 'warning');
      return;
    }
    if (!title.trim()) {
      showToast('Enter a task title.', 'warning');
      return;
    }
    if (!isValidEmail(selectedEmp.email)) {
      showToast(
        `${selectedEmp.name} has no email linked yet. Update it under Employees or Settings → Team Access so they can see this task.`,
        'warning'
      );
      return;
    }
    setSaving(true);
    try {
      await assignTask({
        employee: selectedEmp,
        title,
        description,
        priority,
        dueDate: dueDate || getLocalToday(),
      });
      setTitle('');
      setDescription('');
      setPriority('Medium');
      showToast(`Task assigned to ${selectedEmp.name}.`, 'success');
    } catch {
      showToast('Could not assign task.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Assign Task
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Assign new work to a staff member. They can start it, mark it complete, and submit up to 10 proof photos for review.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className={`${cardCls} p-5 space-y-4 lg:col-span-5 h-fit`}
        >
          <div>
            <label className={labelCls}>Assign to staff *</label>
            <select
              value={selectedEmp?.id || ''}
              onChange={(e) => setEmpId(e.target.value)}
              className={inputCls}
              required
            >
              {activeEmployees.length === 0 && (
                <option value="">No active employees</option>
              )}
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.code} · {emp.dept})
                  {!isValidEmail(emp.email) ? ' — No email' : ''}
                </option>
              ))}
            </select>
            {selectedEmp && !isValidEmail(selectedEmp.email) && (
              <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                Link this employee&apos;s login email under Settings → Team Access so they can see assigned tasks.
              </p>
            )}
          </div>

          <div>
            <label className={labelCls}>Task title *</label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Site inspection at Anna Nagar"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Description / instructions</label>
            <textarea
              rows={4}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share key steps, location, or expected photo proof..."
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={inputCls}
              >
                {TASK_PRIORITY_LIST.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Due date *</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || activeEmployees.length === 0}
            className={`${btnPrimaryCls} w-full`}
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Assigning...' : 'Assign task'}
          </button>
        </form>

        <div className={`${cardCls} lg:col-span-7 overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recently assigned ({recentTasks.length})
            </h3>
          </div>
          {recentTasks.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              No tasks assigned yet. Use the form on the left to create the first task.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentTasks.map((t) => (
                <div
                  key={t.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setDetailTask(t)}
                    className="flex items-start gap-3 min-w-0 text-left flex-1"
                  >
                    <InitialsAvatar name={t.employeeName} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {t.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{t.employeeName}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="w-3 h-3" />
                          {formatDDMMYYYY(t.dueDate)}
                        </span>
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <TaskPriorityBadge priority={t.priority} />
                    <TaskStatusBadge status={t.status} />
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(t)}
                      aria-label="Delete task"
                      className={btnDangerGhostCls}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <TaskDetailModal task={detailTask} onClose={() => setDetailTask(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete task"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}" assigned to ${deleteTarget.employeeName}? Any attached report photos will also be removed.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          try {
            await deleteTask(target.id);
            showToast('Task deleted.', 'success');
          } catch {
            showToast('Could not delete task.', 'error');
          }
        }}
      />
    </div>
  );
}
