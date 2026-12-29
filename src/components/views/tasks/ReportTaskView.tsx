import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Camera,
  Eye,
  Send,
  X,
} from 'lucide-react';
import { useHrData } from '../../../contexts/HrDataContext';
import { formatDDMMYYYY } from '../../../lib/dates';
import { TaskRecord } from '../../../types/hr';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  inputCls,
  labelCls,
  useToast,
} from '../../UiPrimitives';
import {
  PhotoLightbox,
  TaskDetailModal,
  TaskPriorityBadge,
  TaskStatusBadge,
} from './TaskShared';
import { compressTaskPhoto, MAX_TASK_PHOTOS } from './taskUtils';

interface LocalPhoto {
  name: string;
  dataUrl: string;
}

function ReportTaskCard({ task }: { task: TaskRecord }) {
  const { loadTaskPhotos, submitTaskReport } = useHrData();
  const { showToast } = useToast();

  const [reportNote, setReportNote] = useState(task.reportNote || '');
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [loadingExisting, setLoadingExisting] = useState(task.photoCount > 0);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    setReportNote(task.reportNote || '');
    if (task.photoCount <= 0) {
      setPhotos([]);
      setLoadingExisting(false);
      return;
    }
    let cancelled = false;
    setLoadingExisting(true);
    loadTaskPhotos(task.id)
      .then((list) => {
        if (!cancelled) {
          setPhotos(list.map((p) => ({ name: p.name, dataUrl: p.dataUrl })));
        }
      })
      .catch(() => {
        if (!cancelled) setPhotos([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingExisting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [task.id, task.photoCount, task.reportNote, loadTaskPhotos]);

  const handlePickPhotos = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = MAX_TASK_PHOTOS - photos.length;
    if (remaining <= 0) {
      showToast(`Maximum ${MAX_TASK_PHOTOS} photos allowed per task.`, 'warning');
      return;
    }
    const files = Array.from(fileList).slice(0, remaining);
    if (fileList.length > remaining) {
      showToast(`Only the first ${remaining} photo(s) were added (max ${MAX_TASK_PHOTOS}).`, 'warning');
    }

    setCompressing(true);
    try {
      const next: LocalPhoto[] = [];
      for (const file of files) {
        try {
          const compressed = await compressTaskPhoto(file);
          next.push(compressed);
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : `Could not add ${file.name}.`,
            'error'
          );
        }
      }
      if (next.length > 0) {
        setPhotos((prev) => [...prev, ...next].slice(0, MAX_TASK_PHOTOS));
      }
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportNote.trim() && photos.length === 0) {
      showToast('Add a completion note or at least one photo before submitting.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await submitTaskReport({
        task,
        reportNote,
        photos,
      });
      showToast('Report submitted! Status changed to Waiting for Review.', 'success');
    } catch {
      showToast('Could not submit report. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const wasRejected = Boolean(task.reviewerNote);

  return (
    <form onSubmit={handleSubmit} className={`${cardCls} p-5 space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {task.title}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Calendar className="w-3 h-3" /> Due {formatDDMMYYYY(task.dueDate)}
            </span>
            {task.completedAt && <span>· Completed {task.completedAt}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <TaskPriorityBadge priority={task.priority} />
          <TaskStatusBadge status={task.status} />
        </div>
      </div>

      {task.description && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{task.description}</p>
      )}

      {wasRejected && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Previous report rejected{task.reviewedBy ? ` by ${task.reviewedBy}` : ''}
            </p>
            <p className="mt-0.5 whitespace-pre-wrap">{task.reviewerNote}</p>
          </div>
        </div>
      )}

      <div>
        <label className={labelCls}>Completion report / work notes</label>
        <textarea
          rows={3}
          maxLength={1000}
          value={reportNote}
          onChange={(e) => setReportNote(e.target.value)}
          placeholder="Describe the work completed..."
          className={inputCls}
        />
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Proof photos ({photos.length} / {MAX_TASK_PHOTOS} max)
          </label>
          <label
            className={`${btnSecondaryCls} px-3 py-1.5 text-xs cursor-pointer ${
              photos.length >= MAX_TASK_PHOTOS || compressing ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{compressing ? 'Processing...' : 'Add photos'}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={photos.length >= MAX_TASK_PHOTOS || compressing}
              className="sr-only"
              onChange={(e) => {
                void handlePickPhotos(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {loadingExisting ? (
          <div className="h-20 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        ) : photos.length > 0 ? (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {photos.map((photo, idx) => (
              <div
                key={`${photo.name}_${idx}`}
                className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 group"
              >
                <button
                  type="button"
                  onClick={() => setLightboxIdx(idx)}
                  className="w-full h-full block"
                >
                  <img
                    src={photo.dataUrl}
                    alt={photo.name}
                    className="w-full h-full object-cover"
                  />
                </button>
                <button
                  type="button"
                  aria-label="Remove photo"
                  onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-1.5 right-1.5 p-1 rounded-md bg-slate-950/75 text-white hover:bg-rose-700 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg px-4 py-5 text-center">
            No photos added yet. You can attach up to {MAX_TASK_PHOTOS} photos.
          </p>
        )}
      </div>

      <div className="pt-1">
        <button
          type="submit"
          disabled={submitting || compressing}
          className={btnPrimaryCls}
        >
          <Send className="w-4 h-4" />
          {submitting
            ? 'Submitting report...'
            : wasRejected
            ? 'Resubmit report for approval'
            : 'Submit report for approval'}
        </button>
      </div>

      <PhotoLightbox
        photos={photos}
        activeIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
      />
    </form>
  );
}

export function ReportTaskView() {
  const { tasks } = useHrData();
  const [detailTask, setDetailTask] = useState<TaskRecord | null>(null);

  const readyToReport = useMemo(
    () => tasks.filter((t) => t.status === 'In Progress' && t.readyForReport),
    [tasks]
  );

  const submittedHistory = useMemo(
    () =>
      tasks.filter(
        (t) => t.status === 'Waiting for Review' || t.status === 'Completed'
      ),
    [tasks]
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Report Task
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Only completed tasks appear here. Add your summary and up to {MAX_TASK_PHOTOS} photos, then submit for Admin approval.
        </p>
      </div>

      {readyToReport.length === 0 ? (
        <EmptyState
          title="No tasks ready for report"
          description="Finish a task in My Tasks and click Complete Task to submit its report here."
        />
      ) : (
        <div className="space-y-4">
          {readyToReport.map((task) => (
            <ReportTaskCard key={task.id} task={task} />
          ))}
        </div>
      )}

      {submittedHistory.length > 0 && (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Submitted reports ({submittedHistory.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {submittedHistory.map((t) => (
              <div
                key={t.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {t.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.photoCount} / {MAX_TASK_PHOTOS} photos
                    {t.submittedAt ? ` · Submitted ${t.submittedAt}` : ''}
                  </p>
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
