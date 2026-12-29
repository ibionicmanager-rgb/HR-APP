import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Camera,
  CheckCircle2,
  Eye,
  Play,
} from 'lucide-react';
import { useHrData } from '../../../contexts/HrDataContext';
import { formatDDMMYYYY, getLocalToday } from '../../../lib/dates';
import { TaskRecord, TaskStatus } from '../../../types/hr';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  useToast,
} from '../../UiPrimitives';
import { TaskDetailModal, TaskPriorityBadge, TaskStatusBadge } from './TaskShared';
import { isTaskOverdue, TASK_STATUS_LIST } from './taskUtils';

export function MyTasksView({
  onOpenReportTask,
}: {
  onOpenReportTask: () => void;
}) {
  const { tasks, startTask, markTaskReadyForReport } = useHrData();
  const { showToast } = useToast();
  const todayIso = getLocalToday();

  const [filter, setFilter] = useState<TaskStatus | 'All'>('All');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailTask, setDetailTask] = useState<TaskRecord | null>(null);

  const counts = useMemo(() => {
    const c = {
      All: tasks.length,
      Pending: 0,
      'In Progress': 0,
      'Waiting for Review': 0,
      Completed: 0,
    };
    for (const t of tasks) {
      c[t.status] += 1;
    }
    return c;
  }, [tasks]);

  const filtered = useMemo(
    () => (filter === 'All' ? tasks : tasks.filter((t) => t.status === filter)),
    [tasks, filter]
  );

  const handleStart = async (task: TaskRecord) => {
    setBusyId(task.id);
    try {
      await startTask(task);
      showToast('Task started. Status changed to In Progress.', 'success');
    } catch {
      showToast('Could not start task.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleComplete = async (task: TaskRecord) => {
    setBusyId(task.id);
    try {
      await markTaskReadyForReport(task);
      showToast('Task marked complete. Submit your report with photos in Report Task.', 'success');
    } catch {
      showToast('Could not update task.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            My Tasks
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Start assigned tasks, mark them complete, and submit your work report with photos for approval.
          </p>
        </div>
      </div>

      {/* Status filter bar */}
      <div className="flex flex-wrap gap-2">
        {(['All', ...TASK_STATUS_LIST] as Array<TaskStatus | 'All'>).map((status) => {
          const active = filter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {status} ({counts[status]})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No tasks here"
          description={
            tasks.length === 0
              ? 'No tasks have been assigned to you yet.'
              : 'Try switching status filters to view other tasks.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((task) => {
            const busy = busyId === task.id;
            const overdue = isTaskOverdue(task.dueDate, task.status, todayIso);
            const wasRejected =
              task.status === 'In Progress' && task.readyForReport && Boolean(task.reviewerNote);

            return (
              <div key={task.id} className={`${cardCls} p-5 flex flex-col gap-4`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 break-words">
                      {task.title}
                    </h3>
                    <p
                      className={`mt-1 text-xs font-mono tabular-nums inline-flex items-center gap-1.5 ${
                        overdue
                          ? 'text-rose-700 dark:text-rose-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Due {formatDDMMYYYY(task.dueDate)}
                      {overdue ? ' (Overdue)' : ''}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <TaskStatusBadge status={task.status} />
                    <TaskPriorityBadge priority={task.priority} />
                  </div>
                </div>

                {task.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {task.description}
                  </p>
                )}

                {wasRejected && (
                  <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Report rejected — please update and resubmit</p>
                      <p className="mt-0.5 whitespace-pre-wrap">{task.reviewerNote}</p>
                    </div>
                  </div>
                )}

                <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {task.status === 'Pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStart(task)}
                        className={btnPrimaryCls}
                      >
                        <Play className="w-3.5 h-3.5" />
                        {busy ? 'Starting...' : 'Start Task'}
                      </button>
                    )}

                    {task.status === 'In Progress' && !task.readyForReport && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleComplete(task)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-green-800 hover:bg-green-900 dark:bg-green-700 dark:hover:bg-green-600 text-white disabled:opacity-50 transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {busy ? 'Updating...' : 'Complete Task'}
                      </button>
                    )}

                    {task.status === 'In Progress' && task.readyForReport && (
                      <button
                        type="button"
                        onClick={onOpenReportTask}
                        className={btnPrimaryCls}
                      >
                        <Camera className="w-4 h-4" />
                        {wasRejected ? 'Resubmit Report' : 'Submit Report'}
                      </button>
                    )}

                    {task.status === 'Waiting for Review' && (
                      <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                        Report sent · Awaiting approval
                      </span>
                    )}

                    {task.status === 'Completed' && (
                      <span className="text-xs font-medium text-green-800 dark:text-green-400">
                        Approved &amp; Completed
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDetailTask(task)}
                    className={`${btnSecondaryCls} px-3 py-1.5 text-xs`}
                  >
                    <Eye className="w-3.5 h-3.5" /> Details
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TaskDetailModal task={detailTask} onClose={() => setDetailTask(null)} />
    </div>
  );
}
