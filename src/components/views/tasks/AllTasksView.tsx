import { useMemo, useState } from 'react';
import { Camera, Eye, Search, Trash2 } from 'lucide-react';
import { useHrData } from '../../../contexts/HrDataContext';
import { formatDDMMYYYY, getLocalToday } from '../../../lib/dates';
import { TaskPriority, TaskRecord, TaskStatus } from '../../../types/hr';
import {
  btnDangerGhostCls,
  btnSecondaryCls,
  cardCls,
  ConfirmDialog,
  EmptyState,
  InitialsAvatar,
  inputCls,
  useToast,
} from '../../UiPrimitives';
import { TaskDetailModal, TaskPriorityBadge, TaskStatusBadge } from './TaskShared';
import {
  isTaskOverdue,
  TASK_PRIORITY_LIST,
  TASK_STATUS_LIST,
} from './taskUtils';

export function AllTasksView() {
  const { tasks, employees, deleteTask } = useHrData();
  const { showToast } = useToast();
  const todayIso = getLocalToday();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'All'>('All');
  const [empFilter, setEmpFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'All'>('All');

  const [detailTask, setDetailTask] = useState<TaskRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskRecord | null>(null);

  const counts = useMemo(() => {
    const c = {
      total: tasks.length,
      pending: 0,
      inProgress: 0,
      waitingReview: 0,
      completed: 0,
    };
    for (const t of tasks) {
      if (t.status === 'Pending') c.pending += 1;
      else if (t.status === 'In Progress') c.inProgress += 1;
      else if (t.status === 'Waiting for Review') c.waitingReview += 1;
      else if (t.status === 'Completed') c.completed += 1;
    }
    return c;
  }, [tasks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (empFilter !== 'All' && t.employeeId !== empFilter) return false;
      if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.description} ${t.employeeName} ${t.employeeCode} ${t.dept}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, search, statusFilter, empFilter, priorityFilter]);

  const kpis: Array<{ label: string; value: number; filter: TaskStatus | 'All' }> = [
    { label: 'Total tasks', value: counts.total, filter: 'All' },
    { label: 'Pending', value: counts.pending, filter: 'Pending' },
    { label: 'In Progress', value: counts.inProgress, filter: 'In Progress' },
    { label: 'Waiting for Review', value: counts.waitingReview, filter: 'Waiting for Review' },
    { label: 'Completed', value: counts.completed, filter: 'Completed' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          All Tasks
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Track status, due dates, and submitted photo reports across all assigned tasks.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpis.map((item) => {
          const active = statusFilter === item.filter;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setStatusFilter(item.filter)}
              className={`${cardCls} p-4 text-left transition-colors ${
                active
                  ? 'ring-2 ring-slate-900/80 dark:ring-blue-500'
                  : 'hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
              <p className="mt-1.5 text-[28px] leading-none font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {item.value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className={`${cardCls} p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3`}>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search task or staff..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as TaskStatus | 'All')}
          className={inputCls}
        >
          <option value="All">All statuses</option>
          {TASK_STATUS_LIST.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={empFilter}
          onChange={(e) => setEmpFilter(e.target.value)}
          className={inputCls}
        >
          <option value="All">All employees</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} ({e.code})
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'All')}
          className={inputCls}
        >
          <option value="All">All priorities</option>
          {TASK_PRIORITY_LIST.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching tasks"
          description={
            tasks.length === 0
              ? 'No tasks have been assigned yet. Open Assign Task to create one.'
              : 'Try adjusting your search or filter selections.'
          }
        />
      ) : (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Assigned to</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Due date</th>
                  <th className="px-4 py-3">Photos</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map((t) => {
                  const overdue = isTaskOverdue(t.dueDate, t.status, todayIso);
                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3 max-w-[280px]">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {t.title}
                        </p>
                        {t.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {t.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-[160px]">
                          <InitialsAvatar name={t.employeeName} />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {t.employeeName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {t.dept}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <TaskPriorityBadge priority={t.priority} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums text-xs">
                        <span
                          className={
                            overdue
                              ? 'text-rose-700 dark:text-rose-400 font-semibold'
                              : 'text-slate-600 dark:text-slate-300'
                          }
                        >
                          {formatDDMMYYYY(t.dueDate)}
                          {overdue ? ' · Overdue' : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {t.photoCount > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <Camera className="w-3.5 h-3.5 text-slate-400" />
                            {t.photoCount}/10
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <TaskStatusBadge status={t.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailTask(t)}
                            className={`${btnSecondaryCls} px-2.5 py-1.5 text-xs`}
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            aria-label="Delete task"
                            className={btnDangerGhostCls}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <TaskDetailModal task={detailTask} onClose={() => setDetailTask(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete task"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}" assigned to ${deleteTarget.employeeName}? Any attached photos will also be removed.`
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
