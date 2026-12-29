import { useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import { TableSkeleton } from '../UiPrimitives';
import { RegularizationPanel } from './RegularizationPanel';

export function RegularizationView() {
  const { isManager } = useAuth();
  const { loading, regularizations } = useHrData();

  const pendingCount = useMemo(
    () => regularizations.filter((r) => r.status === 'Pending').length,
    [regularizations]
  );

  if (loading) return <TableSkeleton rows={6} />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Attendance regularization
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
          {pendingCount} pending · {regularizations.length} total
          {isManager
            ? ' · Approving a request updates attendance automatically.'
            : ' · Submit missed punches or past-date corrections for approval.'}
        </p>
      </div>

      <RegularizationPanel />
    </div>
  );
}
