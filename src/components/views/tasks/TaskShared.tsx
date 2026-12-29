import { useEffect, useState } from 'react';
import { Calendar, Camera, CheckCircle2, Clock, X } from 'lucide-react';
import { useHrData } from '../../../contexts/HrDataContext';
import { formatDDMMYYYY, getLocalToday } from '../../../lib/dates';
import { TaskPhoto, TaskPriority, TaskRecord, TaskStatus } from '../../../types/hr';
import { InitialsAvatar, Modal } from '../../UiPrimitives';
import {
  getTaskPriorityClass,
  getTaskStatusClass,
  isTaskOverdue,
} from './taskUtils';

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${getTaskStatusClass(
        status
      )}`}
    >
      {status}
    </span>
  );
}

export function TaskPriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap ${getTaskPriorityClass(
        priority
      )}`}
    >
      {priority}
    </span>
  );
}

export function PhotoLightbox({
  photos,
  activeIndex,
  onClose,
}: {
  photos: Array<{ name: string; dataUrl: string }>;
  activeIndex: number | null;
  onClose: () => void;
}) {
  if (activeIndex === null || !photos[activeIndex]) return null;
  const current = photos[activeIndex];
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Task photo preview"
    >
      <div
        className="relative max-w-4xl w-full flex flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-full flex items-center justify-between text-white">
          <span className="text-xs font-medium truncate">
            {current.name} ({activeIndex + 1} / {photos.length})
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo preview"
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <img
          src={current.dataUrl}
          alt={current.name}
          className="max-h-[80vh] max-w-full rounded-xl object-contain bg-slate-900 border border-white/10"
        />
      </div>
    </div>
  );
}

export function TaskPhotoGallery({
  taskId,
  photoCount,
}: {
  taskId: string;
  photoCount: number;
}) {
  const { loadTaskPhotos } = useHrData();
  const [photos, setPhotos] = useState<TaskPhoto[]>([]);
  const [loading, setLoading] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (photoCount <= 0) {
      setPhotos([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    loadTaskPhotos(taskId)
      .then((list) => {
        if (!cancelled) setPhotos(list);
      })
      .catch(() => {
        if (!cancelled) setPhotos([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [taskId, photoCount, loadTaskPhotos]);

  if (photoCount <= 0) {
    return (
      <p className="text-xs text-slate-500 dark:text-slate-400">No photos attached.</p>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 animate-pulse">
        {Array.from({ length: Math.min(photoCount, 5) }).map((_, i) => (
          <div
            key={i}
            className="aspect-square rounded-lg bg-slate-200 dark:bg-slate-800"
          />
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {photos.map((photo, idx) => (
          <button
            key={photo.id}
            type="button"
            onClick={() => setLightboxIdx(idx)}
            className="group relative aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <img
              src={photo.dataUrl}
              alt={photo.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-150"
            />
          </button>
        ))}
      </div>
      <PhotoLightbox
        photos={photos}
        activeIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
      />
    </>
  );
}

export function TaskDetailModal({
  task,
  onClose,
}: {
  task: TaskRecord | null;
  onClose: () => void;
}) {
  if (!task) return null;
  const overdue = isTaskOverdue(task.dueDate, task.status, getLocalToday());

  return (
    <Modal open={Boolean(task)} title="Task details" onClose={onClose} maxWidth="max-w-2xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 break-words">
              {task.title}
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <TaskStatusBadge status={task.status} />
              <TaskPriorityBadge priority={task.priority} />
              <span
                className={`inline-flex items-center gap-1 text-xs font-mono tabular-nums ${
                  overdue
                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                Due {formatDDMMYYYY(task.dueDate)}
                {overdue ? ' (Overdue)' : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <InitialsAvatar name={task.employeeName} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {task.employeeName}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {task.employeeCode} · {task.dept} · Assigned by {task.assignedByName}
            </p>
          </div>
        </div>

        {task.description && (
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Instructions
            </p>
            <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              {task.description}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {task.startedAt && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Started: {task.startedAt}</span>
            </div>
          )}
          {task.completedAt && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <CheckCircle2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Marked complete: {task.completedAt}</span>
            </div>
          )}
          {task.submittedAt && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <Camera className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Report submitted: {task.submittedAt}</span>
            </div>
          )}
          {task.reviewedAt && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <CheckCircle2 className="w-3.5 h-3.5 text-green-700 dark:text-green-400 shrink-0" />
              <span>Reviewed: {task.reviewedAt}</span>
            </div>
          )}
        </div>

        {(task.reportNote || task.photoCount > 0) && (
          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Staff Completion Report ({task.photoCount} / 10 photos)
            </h4>
            {task.reportNote && (
              <p className="text-sm text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3 whitespace-pre-wrap leading-relaxed">
                {task.reportNote}
              </p>
            )}
            <TaskPhotoGallery taskId={task.id} photoCount={task.photoCount} />
          </div>
        )}

        {task.reviewerNote && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              task.status === 'Completed'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-200'
            }`}
          >
            <p className="font-semibold">
              {task.status === 'Completed' ? 'Approval note' : 'Sent back for revision'}
              {task.reviewedBy ? ` · ${task.reviewedBy}` : ''}
            </p>
            <p className="mt-1 whitespace-pre-wrap">{task.reviewerNote}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
