import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Eye, RotateCcw } from 'lucide-react';
import { useHrData } from '../../../contexts/HrDataContext';
import { formatDDMMYYYY } from '../../../lib/dates';
import { TaskRecord } from '../../../types/hr';
import {
  btnSecondaryCls,
  cardCls,
  EmptyState,
  InitialsAvatar,
  inputCls,
  labelCls,
  useToast,
} from '../../UiPrimitives';
import {
  TaskDetailModal,
  TaskPhotoGallery,
  TaskPriorityBadge,
  TaskStatusBadge,
} from './TaskShared';

export function ReviewTaskReportView() {
  const { tasks, reviewTaskReport } = useHrData();
  const { showToast } = useToast();

  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailTask, setDetailTask] = useState<TaskRecord | null>(null);

  const waitingReview = useMemo(
    () => tasks.filter((t) => t.status === 'Waiting for Review'),
    [tasks]
  );

  const completedHistory = useMemo(
    () => tasks.filter((t) => t.status === 'Completed').slice(0, 15),
    [tasks]
  );

  const handleDecision = async (task: TaskRecord, decision: 'Approved' | 'Rejected') => {
    const note = (notesById[task.id] || '').trim();
    if (decision === 'Rejected' && !note) {
      showToast('Add a brief reason before rejecting so staff knows what to fix.', 'warning');
      return;
    }
    setBusyId(task.id);
    try {
      await reviewTaskReport({ task, decision, reviewerNote: note });
      setNotesById((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
      showToast(
        decision === 'Approved'
          ? 'Task report approved and marked Completed.'
          : 'Task rejected and sent back to In Progress.',
        decision === 'Approved' ? 'success' : 'info'
      );
    } catch {
      showToast('Could not save review decision.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Review Task Report
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Approve submitted staff reports to mark tasks Completed, or Reject to move them back to In Progress for revision.
        </p>
      </div>

      {waitingReview.length === 0 ? (
        <EmptyState
          title="No reports waiting for review"
          description="When staff members submit completion reports with photos, they will appear here for approval."
        />
      ) : (
        <div className="space-y-4">
          {waitingReview.map((task) => {
            const busy = busyId === task.id;
            return (
              <div key={task.id} className={`${cardCls} p-5 space-y-4`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <InitialsAvatar name={task.employeeName} size="md" />
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {task.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {task.employeeName}
                        </span>
                        <span>· {task.dept}</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="w-3 h-3" /> Due {formatDDMMYYYY(task.dueDate)}
                        </span>
                        {task.submittedAt && <span>· Submitted {task.submittedAt}</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <TaskPriorityBadge priority={task.priority} />
                    <TaskStatusBadge status={task.status} />
                  </div>
                </div>

                {task.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-600 dark:text-slate-300">Instructions:</span>{' '}
                    {task.description}
                  </p>
                )}

                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Staff completion note
                    </p>
                    <p className="mt-1 text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {task.reportNote || 'No written note provided.'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Attached photos ({task.photoCount} / 10)
                    </p>
                    <TaskPhotoGallery taskId={task.id} photoCount={task.photoCount} />
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div>
                    <label className={labelCls}>
                      Reviewer remark (required if rejecting)
                    </label>
                    <input
                      type="text"
                      maxLength={400}
                      value={notesById[task.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [task.id]: e.target.value }))
                      }
                      placeholder="Add approval comment or explain what needs correction..."
                      className={inputCls}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision(task, 'Approved')}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-green-800 hover:bg-green-900 dark:bg-green-700 dark:hover:bg-green-600 text-white disabled:opacity-50 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {busy ? 'Saving...' : 'Approve & Complete'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision(task, 'Rejected')}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-rose-700 hover:bg-rose-800 text-white disabled:opacity-50 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Reject (Back to In Progress)
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {completedHistory.length > 0 && (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recently completed ({completedHistory.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {completedHistory.map((t) => (
              <div
                key={t.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <InitialsAvatar name={t.employeeName} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {t.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {t.employeeName} · {t.photoCount} photo{t.photoCount === 1 ? '' : 's'}
                      {t.reviewedAt ? ` · Approved ${t.reviewedAt}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <TaskStatusBadge status={t.status} />
                  <button
                    type="button"
                    onClick={() => setDetailTask(t)}
                    className={`${btnSecondaryCls} px-2.5 py-1.5 text-xs`}
                  >
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <TaskDetailModal task={detailTask} onClose={() => setDetailTask(null)} />
    </div>
  );
}
