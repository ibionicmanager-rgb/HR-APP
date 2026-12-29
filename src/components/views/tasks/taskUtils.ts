import { TaskPriority, TaskStatus } from '../../../types/hr';

export const MAX_TASK_PHOTOS = 10;
export const MAX_PHOTO_DATA_URL_LEN = 235000;

export const TASK_STATUS_LIST: TaskStatus[] = [
  'Pending',
  'In Progress',
  'Waiting for Review',
  'Completed',
];

export const TASK_PRIORITY_LIST: TaskPriority[] = ['Low', 'Medium', 'High'];

export function getTaskStatusClass(status: TaskStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-green-800 text-white dark:bg-green-700 dark:text-white';
    case 'Waiting for Review':
      return 'bg-amber-50 text-amber-900 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-900/70';
    case 'In Progress':
      return 'bg-blue-50 text-blue-900 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-900/70';
    case 'Pending':
    default:
      return 'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export function getTaskPriorityClass(priority: TaskPriority): string {
  switch (priority) {
    case 'High':
      return 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-900/60';
    case 'Medium':
      return 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-900/60';
    case 'Low':
    default:
      return 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700';
  }
}

export function isTaskOverdue(dueDate: string, status: TaskStatus, todayIso: string): boolean {
  if (status === 'Completed' || !dueDate) return false;
  return dueDate < todayIso;
}

/**
 * Compresses an uploaded image file client-side into a compact JPEG data URL
 * guaranteed to fit inside Firestore's per-photo size constraint.
 */
export function compressTaskPhoto(file: File): Promise<{ name: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Only image files are supported.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        const attempts: Array<{ maxDim: number; quality: number }> = [
          { maxDim: 1024, quality: 0.72 },
          { maxDim: 860, quality: 0.62 },
          { maxDim: 720, quality: 0.5 },
          { maxDim: 560, quality: 0.42 },
        ];

        for (const { maxDim, quality } of attempts) {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas is unavailable in this browser.'));
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          if (dataUrl.length <= MAX_PHOTO_DATA_URL_LEN) {
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
            resolve({
              name: `${baseName.slice(0, 100)}.jpg`,
              dataUrl,
            });
            return;
          }
        }

        reject(new Error(`${file.name} is too large even after compression.`));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
