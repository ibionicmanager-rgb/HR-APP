import React, { createContext, useCallback, useContext, useState } from 'react';
import { Moon, Sun, X } from 'lucide-react';

/* ---------- Toast ---------- */
interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error' | 'warning';
}

interface ToastCtx {
  showToast: (message: string, tone?: ToastItem['tone']) => void;
}

const ToastContext = createContext<ToastCtx>({ showToast: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setItems((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        aria-live="polite"
      >
        {items.map((item) => {
          const style =
            item.tone === 'error'
              ? 'bg-rose-900 text-rose-50 border-rose-700'
              : item.tone === 'success'
              ? 'bg-emerald-900 text-emerald-50 border-emerald-700'
              : item.tone === 'warning'
              ? 'bg-amber-900 text-amber-50 border-amber-700'
              : 'bg-slate-900 text-slate-50 border-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-300';
          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 text-sm rounded-lg border shadow-sm transition-opacity ${style}`}
            >
              <span>{item.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
                className="opacity-70 hover:opacity-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

/* ---------- Modal ---------- */
export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg my-auto`}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Confirm Dialog ---------- */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  checkboxLabel,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  checkboxLabel?: string;
  onCancel: () => void;
  onConfirm: (checked: boolean) => void;
}) {
  const [checked, setChecked] = useState(true);

  if (!open) return null;
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{description}</p>
      {checkboxLabel && (
        <label className="mt-4 flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 accent-blue-700"
          />
          <span>{checkboxLabel}</span>
        </label>
      )}
      <div className="mt-6 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onConfirm(checked)}
          className={`px-4 py-2 text-sm font-medium rounded-lg text-white transition-colors ${
            destructive
              ? 'bg-rose-700 hover:bg-rose-800'
              : 'bg-blue-700 hover:bg-blue-800'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/* ---------- Theme Toggle ---------- */
export function ThemeToggle({
  dark,
  onToggle,
}: {
  dark: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
    >
      {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}

/* ---------- Attendance Semantic Cell Style ---------- */
export function getAttendanceCellClass(
  key:
    | 'present'
    | 'out-pending'
    | 'permission'
    | 'half-day'
    | 'absent'
    | 'absent-pending'
    | 'week-off'
    | 'week-off-pending'
    | 'holiday'
    | 'none'
): string {
  switch (key) {
    case 'present':
      return 'bg-green-800 text-white dark:bg-green-700 dark:text-white';
    case 'out-pending':
      return 'bg-orange-50 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200';
    case 'permission':
      return 'bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200';
    case 'half-day':
      return 'bg-lime-50 text-lime-900 dark:bg-lime-950/60 dark:text-lime-200';
    case 'absent':
      return 'bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200';
    case 'absent-pending':
      return 'bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200';
    case 'week-off':
    case 'week-off-pending':
      return 'bg-teal-50 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200';
    case 'holiday':
      return 'bg-purple-50 text-purple-900 dark:bg-purple-950/60 dark:text-purple-200';
    default:
      return 'text-slate-400 dark:text-slate-500';
  }
}

export function AttendanceLegend() {
  const items: Array<{ label: string; cls: string }> = [
    { label: 'Present', cls: 'bg-green-800 text-white dark:bg-green-700 dark:text-white' },
    { label: 'OUT pending', cls: 'bg-orange-50 text-orange-900 border border-orange-200/80 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-900/60' },
    { label: 'Permission', cls: 'bg-blue-50 text-blue-900 border border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-900/60' },
    { label: 'Half day', cls: 'bg-lime-50 text-lime-900 border border-lime-200/80 dark:bg-lime-950/60 dark:text-lime-200 dark:border-lime-900/60' },
    { label: 'Absent', cls: 'bg-rose-50 text-rose-900 border border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-900/60' },
    { label: 'Pending leave', cls: 'bg-amber-50 text-amber-900 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-900/60' },
    { label: 'Week off', cls: 'bg-teal-50 text-teal-900 border border-teal-200/80 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-900/60' },
    { label: 'Public holiday', cls: 'bg-purple-50 text-purple-900 border border-purple-200/80 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-900/60' },
  ];
  return (
    <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
      {items.map((item) => (
        <span key={item.label} className={`px-2 py-0.5 rounded-md whitespace-nowrap ${item.cls}`}>
          {item.label}
        </span>
      ))}
    </div>
  );
}

/* ---------- Initials Avatar ---------- */
export function InitialsAvatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'md' }) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  const initials = parts.length >= 2
    ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
    : (parts[0]?.slice(0, 2) || '?').toUpperCase();
  const dim = size === 'md' ? 'w-9 h-9 text-xs' : 'w-8 h-8 text-[11px]';
  return (
    <span
      aria-hidden="true"
      className={`${dim} rounded-lg bg-slate-100 text-slate-700 border border-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700/80 font-semibold inline-flex items-center justify-center shrink-0 select-none`}
    >
      {initials}
    </span>
  );
}

/* ---------- Empty State & Loading ---------- */
export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-12 text-center">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-11 rounded-lg bg-slate-200/70 dark:bg-slate-800/70"
        />
      ))}
    </div>
  );
}

/* ---------- Form Control Classes ---------- */
export const inputCls =
  'w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 hover:border-slate-300 dark:hover:border-slate-600 focus:border-blue-600 dark:focus:border-blue-400 transition-colors duration-150';

export const labelCls =
  'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 active:scale-[0.99] disabled:opacity-50 text-white transition-all duration-150 whitespace-nowrap shrink-0';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 active:scale-[0.99] disabled:opacity-50 transition-all duration-150 whitespace-nowrap shrink-0';

export const btnDangerGhostCls =
  'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors duration-150 whitespace-nowrap shrink-0';

export const cardCls =
  'bg-white dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none';
