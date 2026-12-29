import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import { formatINR, getLocalToday } from '../../lib/dates';
import { getNextEmployeeCode, isUnlimitedWeekOffDept } from '../../lib/hrLogic';
import { Candidate, CandidateStage } from '../../types/hr';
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

const STAGES: CandidateStage[] = ['Applied', 'Interview', 'Offer', 'Hired', 'Rejected'];

export function HiringView() {
  const { isAdmin } = useAuth();
  const { employees, candidates, saveCandidate, deleteCandidate, saveEmployee } = useHrData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'All' | CandidateStage>('All');

  const [candModal, setCandModal] = useState(false);
  const [editing, setEditing] = useState<Candidate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Candidate | null>(null);

  const [hireTarget, setHireTarget] = useState<Candidate | null>(null);
  const [hireCode, setHireCode] = useState('');
  const [hireDept, setHireDept] = useState('General');
  const [hireSalary, setHireSalary] = useState('0');
  const [hireStart, setHireStart] = useState('09:30');
  const [hireEnd, setHireEnd] = useState('18:30');
  const [hireWo, setHireWo] = useState('4');

  const [name, setName] = useState('');
  const [pos, setPos] = useState('');
  const [dept, setDept] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [expectedSalary, setExpectedSalary] = useState('');
  const [stage, setStage] = useState<CandidateStage>('Applied');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return candidates.filter((c) => {
      if (stageFilter !== 'All' && c.stage !== stageFilter) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.pos.toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [candidates, stageFilter, search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPos('');
    setDept('');
    setEmail('');
    setPhone('');
    setExpectedSalary('');
    setStage('Applied');
    setNotes('');
    setCandModal(true);
  };

  const openEdit = (c: Candidate) => {
    setEditing(c);
    setName(c.name);
    setPos(c.pos);
    setDept(c.dept || '');
    setEmail(c.email || '');
    setPhone(c.phone || '');
    setExpectedSalary(c.expectedSalary ? String(c.expectedSalary) : '');
    setStage(c.stage);
    setNotes(c.notes || '');
    setCandModal(true);
  };

  const openHire = (c: Candidate) => {
    setHireTarget(c);
    setHireCode(getNextEmployeeCode(employees));
    setHireDept(c.dept || 'General');
    setHireSalary(c.expectedSalary ? String(c.expectedSalary) : '0');
    setHireStart('09:30');
    setHireEnd('18:30');
    setHireWo('4');
  };

  const handleSaveCand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Candidate name is required.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveCandidate(
        {
          name: name.trim(),
          pos: pos.trim() || '-',
          dept: dept.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          expectedSalary: Number(expectedSalary || 0),
          stage,
          notes: notes.trim(),
          hiredEmployeeId: editing?.hiredEmployeeId || '',
        },
        editing?.id
      );
      showToast(editing ? 'Candidate updated.' : 'Candidate added.', 'success');
      setCandModal(false);
    } catch {
      showToast('Could not save candidate.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmHire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hireTarget) return;
    setSaving(true);
    try {
      const empId = await saveEmployee({
        code: hireCode.trim().toUpperCase() || getNextEmployeeCode(employees),
        name: hireTarget.name,
        role: hireTarget.pos,
        dept: hireDept.trim() || 'General',
        email: (hireTarget.email || '').trim().toLowerCase(),
        phone: hireTarget.phone || '',
        salary: Math.max(0, Number(hireSalary) || 0),
        workStart: hireStart,
        workEnd: hireEnd,
        weekOffLimit: isUnlimitedWeekOffDept(hireDept) ? 0 : Number(hireWo || 0),
        attendanceEnabled: true,
        joiningDate: getLocalToday(),
        status: 'Active',
      });
      await deleteCandidate(hireTarget.id);
      showToast(`${hireTarget.name} onboarded (${hireCode || empId}).`, 'success');
      setHireTarget(null);
    } catch {
      showToast('Could not convert candidate to employee.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = async (c: Candidate, nextStage: CandidateStage) => {
    try {
      await saveCandidate(
        {
          name: c.name,
          pos: c.pos,
          dept: c.dept || '',
          email: c.email || '',
          phone: c.phone || '',
          expectedSalary: c.expectedSalary || 0,
          stage: nextStage,
          notes: c.notes || '',
          hiredEmployeeId: c.hiredEmployeeId || '',
        },
        c.id
      );
      showToast(`${c.name} moved to ${nextStage}.`, 'info');
    } catch {
      showToast('Could not update stage.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Hiring pipeline
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {candidates.length} candidates across {STAGES.length} stages
          </p>
        </div>
        <button type="button" onClick={openAdd} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" /> Add candidate
        </button>
      </div>

      {/* Stage counts + search */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {STAGES.map((s) => {
          const count = candidates.filter((c) => c.stage === s).length;
          const active = stageFilter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setStageFilter(active ? 'All' : s)}
              className={`${cardCls} p-3.5 text-left transition-colors ${
                active ? 'border-blue-600 dark:border-blue-400 bg-blue-50/40 dark:bg-blue-950/30' : ''
              }`}
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{s}</p>
              <p className="mt-1 text-xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {count}
              </p>
            </button>
          );
        })}
      </div>

      <div className={`${cardCls} p-4 flex flex-col sm:flex-row gap-3`}>
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate name, position, email..."
            className={`${inputCls} pl-9`}
          />
        </div>
        {stageFilter !== 'All' && (
          <button
            type="button"
            onClick={() => setStageFilter('All')}
            className={btnSecondaryCls}
          >
            Clear filter
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No candidates found"
          description="Add applicants to track interviews, offers, and one-click onboarding into the employee directory."
          actionLabel="Add candidate"
          onAction={openAdd}
        />
      ) : (
        <div className={`${cardCls} divide-y divide-slate-200 dark:divide-slate-800`}>
          {filtered.map((c) => (
            <div
              key={c.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {c.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {c.pos}
                  {c.dept ? ` · ${c.dept}` : ''}
                  {c.expectedSalary ? ` · ₹${formatINR(c.expectedSalary)}/mo` : ''}
                  {c.email ? ` · ${c.email}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={c.stage}
                  onChange={(e) => handleStageChange(c, e.target.value as CandidateStage)}
                  className={`${inputCls} w-32`}
                >
                  {STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {c.stage === 'Hired' && isAdmin && (
                  <button
                    type="button"
                    onClick={() => openHire(c)}
                    className={btnPrimaryCls}
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Add to employees
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Edit candidate"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(c)}
                  className={btnDangerGhostCls}
                  aria-label="Delete candidate"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Candidate Modal */}
      <Modal
        open={candModal}
        title={editing ? 'Edit candidate' : 'Add candidate'}
        onClose={() => setCandModal(false)}
      >
        <form onSubmit={handleSaveCand} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Full name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Position</label>
              <input
                type="text"
                value={pos}
                onChange={(e) => setPos(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Department</label>
              <input
                type="text"
                value={dept}
                onChange={(e) => setDept(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Expected salary (₹)</label>
              <input
                type="number"
                min="0"
                value={expectedSalary}
                onChange={(e) => setExpectedSalary(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Stage</label>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as CandidateStage)}
              className={inputCls}
            >
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Interview notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setCandModal(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save candidate'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Convert Hired Candidate to Employee Modal (Fixes missing code/shift/weekoff bug!) */}
      <Modal
        open={Boolean(hireTarget)}
        title={`Onboard ${hireTarget?.name || ''}`}
        onClose={() => setHireTarget(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmHire} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Employee ID</label>
              <input
                type="text"
                required
                value={hireCode}
                onChange={(e) => setHireCode(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Department</label>
              <input
                type="text"
                required
                value={hireDept}
                onChange={(e) => setHireDept(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Monthly salary (₹)</label>
            <input
              type="number"
              min="0"
              value={hireSalary}
              onChange={(e) => setHireSalary(e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Shift start</label>
              <input
                type="time"
                value={hireStart}
                onChange={(e) => setHireStart(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Shift end</label>
              <input
                type="time"
                value={hireEnd}
                onChange={(e) => setHireEnd(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Week-off limit / cycle</label>
            <select
              value={hireWo}
              onChange={(e) => setHireWo(e.target.value)}
              className={inputCls}
            >
              <option value="0">Not set</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} per cycle
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setHireTarget(null)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Onboarding...' : 'Create employee'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name || 'candidate'}?`}
        description="This permanently removes the candidate from your hiring pipeline."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteCandidate(deleteTarget.id);
          showToast('Candidate deleted.', 'info');
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
