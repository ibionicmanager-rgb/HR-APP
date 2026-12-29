import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Mail,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { createStaffAuthAccount, sendUserPasswordReset } from '../../lib/firebase';
import { mapAuthError } from '../../contexts/AuthContext';
import { useHrData } from '../../contexts/HrDataContext';
import {
  formatINR2,
  getCurrentCycleMonth,
  getCycleForMonth,
  getLocalToday,
  monthLabel,
  shiftMonth,
} from '../../lib/dates';
import {
  buildPayslipSummaryText,
  computePayrollForCycle,
  DEFAULT_ROLE_CONFIGS,
  fillLetterTemplate,
  isValidEmail,
  sanitizeIdSegment,
  TAB_DEFS,
} from '../../lib/hrLogic';
import {
  downloadJsonFile,
  downloadLetterPdf,
  downloadPayslipPdf,
} from '../../lib/exports';
import { parseBackupJson } from '../../lib/backupImport';
import { HrBackupPayload, MemberAccess, TabId } from '../../types/hr';
import {
  btnDangerGhostCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  ConfirmDialog,
  inputCls,
  labelCls,
  useToast,
} from '../UiPrimitives';

type SubTab = 'company' | 'cycle' | 'welcome' | 'offer' | 'slip' | 'access' | 'perm' | 'backup';

const SUB_TABS: Array<{ id: SubTab; label: string }> = [
  { id: 'company', label: 'Company' },
  { id: 'cycle', label: 'Salary Cycle' },
  { id: 'welcome', label: 'Welcome Letter' },
  { id: 'offer', label: 'Offer Letter' },
  { id: 'slip', label: 'Payslip' },
  { id: 'access', label: 'Team Access' },
  { id: 'perm', label: 'Permissions' },
  { id: 'backup', label: 'Backup / Restore' },
];

export function SettingsView() {
  const {
    settings,
    roleConfigs,
    members,
    employees,
    attendanceMap,
    expenses,
    payrollRecordsMap,
    holidaysMap,
    saveSettings,
    saveRoleConfig,
    deleteRoleConfig,
    saveMember,
    deleteMember,
    saveEmployee,
    exportBackupPayload,
    restoreBackupPayload,
  } = useHrData();
  const { showToast } = useToast();

  const [sub, setSub] = useState<SubTab>('company');

  // Company state
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [address, setAddress] = useState(settings.address);
  const [signatory, setSignatory] = useState(settings.signatory);
  const [logoDataUrl, setLogoDataUrl] = useState(settings.logoDataUrl || '');
  const [logoWidth, setLogoWidth] = useState(settings.logoWidth || 0);
  const [logoHeight, setLogoHeight] = useState(settings.logoHeight || 0);

  // Cycle state
  const [cycleDay, setCycleDay] = useState(String(settings.cycleStartDay || 5));

  // Letter state
  const [welcomeTpl, setWelcomeTpl] = useState(settings.welcomeTemplate);
  const [offerTpl, setOfferTpl] = useState(settings.offerTemplate);
  const [docEmpId, setDocEmpId] = useState(employees[0]?.id || '');
  const [joiningDate, setJoiningDate] = useState(getLocalToday());

  useEffect(() => {
    setCompanyName(settings.companyName);
    setAddress(settings.address);
    setSignatory(settings.signatory);
    setLogoDataUrl(settings.logoDataUrl || '');
    setLogoWidth(settings.logoWidth || 0);
    setLogoHeight(settings.logoHeight || 0);
    setCycleDay(String(settings.cycleStartDay || 5));
    setWelcomeTpl(settings.welcomeTemplate);
    setOfferTpl(settings.offerTemplate);
  }, [
    settings.companyName,
    settings.address,
    settings.signatory,
    settings.logoDataUrl,
    settings.logoWidth,
    settings.logoHeight,
    settings.cycleStartDay,
    settings.welcomeTemplate,
    settings.offerTemplate,
  ]);

  // Payslip state
  const [slipMonth, setSlipMonth] = useState(() =>
    getCurrentCycleMonth(settings.cycleStartDay)
  );

  // Team Access state
  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState('Staff');
  const [memberEmpId, setMemberEmpId] = useState('');
  const [memberActive, setMemberActive] = useState(true);
  const [createPasswordLogin, setCreatePasswordLogin] = useState(true);
  const [memberPassword, setMemberPassword] = useState('');
  const [showMemberPassword, setShowMemberPassword] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
    role: string;
  } | null>(null);
  const [editingMember, setEditingMember] = useState<MemberAccess | null>(null);
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<MemberAccess | null>(null);

  // Role config state
  const [newRoleName, setNewRoleName] = useState('');

  // Backup restore preview
  const [pendingRestore, setPendingRestore] = useState<HrBackupPayload | null>(null);
  const [restoreReplaceAll, setRestoreReplaceAll] = useState(true);
  const [restoring, setRestoring] = useState(false);
  const [saving, setSaving] = useState(false);

  const effectiveRoles = roleConfigs.length > 0 ? roleConfigs : DEFAULT_ROLE_CONFIGS;
  const availableRoleNames = ['Admin', ...effectiveRoles.map((r) => r.name)];

  const selectedDocEmp =
    employees.find((e) => e.id === docEmpId) || employees[0] || null;

  const slipRow = useMemo(() => {
    if (!selectedDocEmp) return null;
    const rows = computePayrollForCycle(
      slipMonth,
      settings.cycleStartDay,
      [selectedDocEmp],
      attendanceMap,
      expenses,
      payrollRecordsMap,
      holidaysMap
    );
    return rows[0] || null;
  }, [
    selectedDocEmp,
    slipMonth,
    settings.cycleStartDay,
    attendanceMap,
    expenses,
    payrollRecordsMap,
    holidaysMap,
  ]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSettings({
        companyName,
        address,
        signatory,
        cycleStartDay: settings.cycleStartDay,
        welcomeTemplate: settings.welcomeTemplate,
        offerTemplate: settings.offerTemplate,
        logoDataUrl: logoDataUrl || undefined,
        logoWidth: logoWidth || undefined,
        logoHeight: logoHeight || undefined,
      });
      showToast('Company details saved.', 'success');
    } catch {
      showToast('Could not save company details.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePickLogo = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 200 / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d')?.drawImage(img, 0, 0, w, h);
        const url = canvas.toDataURL('image/png');
        if (url.length > 115000) {
          showToast('Logo image is too large. Please pick a simpler image.', 'warning');
          return;
        }
        setLogoDataUrl(url);
        setLogoWidth(w);
        setLogoHeight(h);
        showToast('Logo ready. Click Save company details.', 'info');
      };
      img.onerror = () => showToast('Could not read the selected image.', 'error');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCycle = async () => {
    const day = Math.floor(Number(cycleDay));
    if (!day || day < 1 || day > 28) {
      showToast('Enter a day between 1 and 28.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveSettings({
        ...settings,
        cycleStartDay: day,
      });
      showToast(`Salary cycle updated to start on day ${day}.`, 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTemplate = async (kind: 'welcome' | 'offer') => {
    setSaving(true);
    try {
      await saveSettings({
        ...settings,
        welcomeTemplate: kind === 'welcome' ? welcomeTpl : settings.welcomeTemplate,
        offerTemplate: kind === 'offer' ? offerTpl : settings.offerTemplate,
      });
      showToast(`${kind === 'offer' ? 'Offer' : 'Welcome'} letter template saved.`, 'success');
    } finally {
      setSaving(false);
    }
  };

  const generateTempPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const values = new Uint32Array(10);
    crypto.getRandomValues(values);
    const pwd = Array.from(values, (v) => chars[v % chars.length]).join('');
    setMemberPassword(pwd);
    setShowMemberPassword(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = memberEmail.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      showToast('Enter a valid email address.', 'warning');
      return;
    }
    if (!memberName.trim()) {
      showToast('Enter display name.', 'warning');
      return;
    }

    const shouldCreateAuth = !editingMember && createPasswordLogin;
    if (shouldCreateAuth && memberPassword.length < 6) {
      showToast('Password must be at least 6 characters.', 'warning');
      return;
    }

    setSaving(true);
    try {
      let authUid: string | undefined = editingMember?.authUid;
      if (shouldCreateAuth) {
        try {
          const result = await createStaffAuthAccount(cleanEmail, memberPassword);
          authUid = result.uid;
        } catch (authErr) {
          const code =
            typeof authErr === 'object' && authErr !== null && 'code' in authErr
              ? String((authErr as { code?: unknown }).code || '')
              : '';
          if (code === 'auth/email-already-in-use') {
            showToast(
              'That email already has a Firebase login. Uncheck "Create email & password login" to grant access, or send a password reset link.',
              'warning'
            );
            return;
          }
          showToast(mapAuthError(authErr) || 'Could not create login account.', 'error');
          return;
        }
      }

      await saveMember(
        {
          email: cleanEmail,
          displayName: memberName.trim(),
          role: memberRole,
          employeeId: memberEmpId,
          authUid,
          active: editingMember ? memberActive : true,
        },
        Boolean(editingMember)
      );

      // Keep the linked employee record's email in sync so Staff login queries & rules match immediately
      if (memberEmpId) {
        const linkedEmp = employees.find((emp) => emp.id === memberEmpId);
        if (linkedEmp && linkedEmp.email.trim().toLowerCase() !== cleanEmail) {
          await saveEmployee(
            {
              code: linkedEmp.code,
              name: linkedEmp.name,
              role: linkedEmp.role,
              dept: linkedEmp.dept,
              email: cleanEmail,
              phone: linkedEmp.phone,
              salary: linkedEmp.salary,
              workStart: linkedEmp.workStart,
              workEnd: linkedEmp.workEnd,
              weekOffLimit: linkedEmp.weekOffLimit,
              attendanceEnabled: linkedEmp.attendanceEnabled,
              joiningDate: linkedEmp.joiningDate,
              status: linkedEmp.status,
            },
            linkedEmp.id
          );
        }
      }

      if (shouldCreateAuth) {
        setCreatedCredentials({
          email: cleanEmail,
          password: memberPassword,
          role: memberRole,
        });
        showToast(`Staff account created for ${cleanEmail}.`, 'success');
      } else {
        showToast(
          editingMember ? 'Member access updated.' : `${cleanEmail} added to Team Access.`,
          'success'
        );
      }

      setEditingMember(null);
      setMemberEmail('');
      setMemberName('');
      setMemberEmpId('');
      setMemberRole('Staff');
      setMemberActive(true);
      setMemberPassword('');
      setShowMemberPassword(false);
    } catch {
      showToast('Could not save member.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendResetLink = async (email: string) => {
    try {
      await sendUserPasswordReset(email);
      showToast(`Password reset email sent to ${email}.`, 'success');
    } catch (err) {
      showToast(mapAuthError(err) || 'Could not send reset email.', 'error');
    }
  };

  const handleToggleRoleTab = async (roleId: string, name: string, tabs: TabId[], tabId: TabId) => {
    const next = tabs.includes(tabId)
      ? tabs.filter((t) => t !== tabId)
      : [...tabs, tabId];
    await saveRoleConfig(roleId, name, next);
  };

  const handleAddRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newRoleName.trim();
    if (!name || name.toLowerCase() === 'admin') {
      showToast('Enter a unique non-Admin role name.', 'warning');
      return;
    }
    if (effectiveRoles.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
      showToast('Role already exists.', 'warning');
      return;
    }
    const id = sanitizeIdSegment(name.toLowerCase());
    await saveRoleConfig(id, name, ['att', 'leave', 'hol']);
    setNewRoleName('');
    showToast(`Role "${name}" created.`, 'success');
  };

  const handlePickRestoreFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { payload, source } = parseBackupJson(String(reader.result));
        setRestoreReplaceAll(source === 'legacy');
        setPendingRestore(payload);
      } catch {
        showToast('Not a valid HR backup JSON file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleLoadAttachedBackup = async () => {
    try {
      const res = await fetch('/assets/aistudio/hr-backup-2026-12-29_7c3cf0ab.json');
      if (!res.ok) throw new Error('Missing file');
      const text = await res.text();
      const { payload } = parseBackupJson(text);
      setRestoreReplaceAll(true);
      setPendingRestore(payload);
    } catch {
      showToast('Could not load attached backup file.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Company profile, salary cycle, letters, payslips, team logins, permissions, and backups.
        </p>
      </div>

      {/* Sub navigation tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSub(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              sub === t.id
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Company */}
      {sub === 'company' && (
        <form onSubmit={handleSaveCompany} className={`${cardCls} p-5 max-w-2xl space-y-4`}>
          <div>
            <label className={labelCls}>Company logo</label>
            <div className="flex items-center gap-4">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt="Company logo"
                  className="h-12 max-w-[160px] object-contain rounded border border-slate-200 dark:border-slate-700 p-1 bg-white"
                />
              ) : (
                <div className="h-12 px-4 flex items-center rounded border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
                  No logo
                </div>
              )}
              <label className={`${btnSecondaryCls} cursor-pointer`}>
                <ImagePlus className="w-4 h-4" />
                <span>{logoDataUrl ? 'Change' : 'Upload'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => handlePickLogo(e.target.files?.[0])}
                />
              </label>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setLogoDataUrl('');
                    setLogoWidth(0);
                    setLogoHeight(0);
                  }}
                  className={btnDangerGhostCls}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>
          </div>

          <div>
            <label className={labelCls}>Company name</label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="iBionic HR"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Registered address</label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, City, State, PIN"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Authorized signatory (name, title)</label>
            <input
              type="text"
              value={signatory}
              onChange={(e) => setSignatory(e.target.value)}
              placeholder="e.g. Rajesh K, Managing Director"
              className={inputCls}
            />
          </div>
          <button type="submit" disabled={saving} className={btnPrimaryCls}>
            {saving ? 'Saving...' : 'Save company details'}
          </button>
        </form>
      )}

      {/* Cycle */}
      {sub === 'cycle' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-3xl">
          <div className={`${cardCls} p-5 space-y-4`}>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Salary cycle start day
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Each cycle runs from this day to the day before it in the following month (1–28).
              </p>
            </div>
            <input
              type="number"
              min="1"
              max="28"
              value={cycleDay}
              onChange={(e) => setCycleDay(e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
            />
            <button type="button" disabled={saving} onClick={handleSaveCycle} className={btnPrimaryCls}>
              Save cycle start
            </button>
          </div>
          <div className={`${cardCls} p-5 space-y-3`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Preview windows
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {[-1, 0, 1].map((delta) => {
                const m = shiftMonth(
                  getCurrentCycleMonth(Number(cycleDay) || 5),
                  delta
                );
                const c = getCycleForMonth(m, Number(cycleDay) || 5);
                return (
                  <div key={m} className="flex items-center justify-between py-2.5">
                    <span className="text-slate-700 dark:text-slate-300">{c.label}</span>
                    <span className="font-mono tabular-nums text-xs text-slate-500">
                      {c.dates.length} days
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Welcome / Offer Letters */}
      {(sub === 'welcome' || sub === 'offer') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className={`${cardCls} p-5 space-y-4`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Employee</label>
                <select
                  value={selectedDocEmp?.id || ''}
                  onChange={(e) => setDocEmpId(e.target.value)}
                  className={inputCls}
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.code})
                    </option>
                  ))}
                </select>
              </div>
              {sub === 'offer' && (
                <div>
                  <label className={labelCls}>Joining date</label>
                  <input
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
              )}
            </div>
            <div>
              <label className={labelCls}>
                Template (placeholders: {'{name} {role} {dept} {id} {salary} {company} {date} {joining} {hours} {signatory}'})
              </label>
              <textarea
                rows={10}
                value={sub === 'offer' ? offerTpl : welcomeTpl}
                onChange={(e) =>
                  sub === 'offer'
                    ? setOfferTpl(e.target.value)
                    : setWelcomeTpl(e.target.value)
                }
                className={inputCls}
              />
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveTemplate(sub)}
              className={btnPrimaryCls}
            >
              Save template
            </button>
          </div>

          <div className={`${cardCls} p-5 space-y-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Preview
            </h3>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-200 leading-relaxed min-h-[240px]">
              {selectedDocEmp
                ? fillLetterTemplate(
                    sub === 'offer' ? offerTpl : welcomeTpl,
                    selectedDocEmp,
                    settings,
                    joiningDate
                  )
                : 'Add an employee first to preview this letter.'}
            </div>
            {selectedDocEmp && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadLetterPdf(
                      sub,
                      selectedDocEmp,
                      {
                        ...settings,
                        welcomeTemplate: welcomeTpl,
                        offerTemplate: offerTpl,
                      },
                      joiningDate
                    );
                    showToast('Letter PDF downloaded.', 'success');
                  }}
                  className={btnPrimaryCls}
                >
                  <Download className="w-4 h-4" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const body = fillLetterTemplate(
                      sub === 'offer' ? offerTpl : welcomeTpl,
                      selectedDocEmp,
                      settings,
                      joiningDate
                    );
                    await navigator.clipboard.writeText(body);
                    showToast('Letter text copied.', 'success');
                  }}
                  className={btnSecondaryCls}
                >
                  <Copy className="w-4 h-4" /> Copy text
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isValidEmail(selectedDocEmp.email)) {
                      showToast('Employee has no valid email address.', 'warning');
                      return;
                    }
                    const subj = encodeURIComponent(
                      sub === 'offer'
                        ? `Offer of Employment - ${selectedDocEmp.role}`
                        : `Welcome to ${settings.companyName || 'the Team'}`
                    );
                    const body = encodeURIComponent(
                      fillLetterTemplate(
                        sub === 'offer' ? offerTpl : welcomeTpl,
                        selectedDocEmp,
                        settings,
                        joiningDate
                      )
                    );
                    window.location.href = `mailto:${selectedDocEmp.email}?subject=${subj}&body=${body}`;
                  }}
                  className={btnSecondaryCls}
                >
                  <Mail className="w-4 h-4" /> Open email
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Payslip */}
      {sub === 'slip' && (
        <div className={`${cardCls} p-5 max-w-2xl space-y-4`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Employee</label>
              <select
                value={selectedDocEmp?.id || ''}
                onChange={(e) => setDocEmpId(e.target.value)}
                className={inputCls}
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Salary cycle month</label>
              <input
                type="month"
                value={slipMonth}
                onChange={(e) => e.target.value && setSlipMonth(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          {slipRow ? (
            <>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-sm">
                <div className="flex justify-between font-medium border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span>{slipRow.employee.name} ({slipRow.employee.code})</span>
                  <span className="text-xs text-slate-500">{monthLabel(slipMonth)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Basic Salary</span>
                  <span className="font-mono tabular-nums">₹{formatINR2(slipRow.basicSalary)}</span>
                </div>
                {slipRow.bonus > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Bonus</span>
                    <span className="font-mono tabular-nums">+ ₹{formatINR2(slipRow.bonus)}</span>
                  </div>
                )}
                {slipRow.allowance > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Allowance</span>
                    <span className="font-mono tabular-nums">+ ₹{formatINR2(slipRow.allowance)}</span>
                  </div>
                )}
                <div className="flex justify-between text-rose-700 dark:text-rose-400">
                  <span>Absent ({slipRow.absentDays} d)</span>
                  <span className="font-mono tabular-nums">- ₹{formatINR2(slipRow.absentCut)}</span>
                </div>
                {slipRow.advance > 0 && (
                  <div className="flex justify-between text-rose-700 dark:text-rose-400">
                    <span>Salary advance</span>
                    <span className="font-mono tabular-nums">- ₹{formatINR2(slipRow.advance)}</span>
                  </div>
                )}
                {slipRow.purchase > 0 && (
                  <div className="flex justify-between text-rose-700 dark:text-rose-400">
                    <span>Staff purchases</span>
                    <span className="font-mono tabular-nums">- ₹{formatINR2(slipRow.purchase)}</span>
                  </div>
                )}
                {slipRow.otherDeduction > 0 && (
                  <div className="flex justify-between text-rose-700 dark:text-rose-400">
                    <span>Other deductions</span>
                    <span className="font-mono tabular-nums">- ₹{formatINR2(slipRow.otherDeduction)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 font-semibold text-base">
                  <span>Net Payable</span>
                  <span className="font-mono tabular-nums">₹{formatINR2(slipRow.netPay)}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadPayslipPdf(slipRow, settings);
                    showToast('Payslip PDF downloaded.', 'success');
                  }}
                  className={btnPrimaryCls}
                >
                  <Download className="w-4 h-4" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const cyc = getCycleForMonth(slipMonth, settings.cycleStartDay);
                    await navigator.clipboard.writeText(
                      buildPayslipSummaryText(slipRow, settings, cyc.label)
                    );
                    showToast('Payslip summary copied.', 'success');
                  }}
                  className={btnSecondaryCls}
                >
                  <Copy className="w-4 h-4" /> Copy summary
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">Add an employee first.</p>
          )}
        </div>
      )}

      {/* Team Access (Email/Password staff creation + Google allowlist) */}
      {sub === 'access' && (
        <div className="space-y-5">
          {createdCredentials && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                <p className="font-semibold">
                  Staff login created ({createdCredentials.role}) — share these details once:
                </p>
                <p className="font-mono">
                  Email: {createdCredentials.email} | Password: {createdCredentials.password}
                </p>
                <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                  For security, this password is not saved in the app. You can send a reset link anytime if forgotten.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      `iBionic HR Login\nEmail: ${createdCredentials.email}\nPassword: ${createdCredentials.password}\nRole: ${createdCredentials.role}`
                    );
                    showToast('Login details copied.', 'success');
                  }}
                  className={btnSecondaryCls}
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
                <button
                  type="button"
                  onClick={() => setCreatedCredentials(null)}
                  className={btnSecondaryCls}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form onSubmit={handleSaveMember} className={`${cardCls} p-5 space-y-4 h-fit`}>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {editingMember ? `Edit ${editingMember.email}` : 'Create staff login'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Create an email & password login directly, or allow an existing Google/Firebase email.
                </p>
              </div>
              <div>
                <label className={labelCls}>Link existing employee (optional)</label>
                <select
                  value={memberEmpId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setMemberEmpId(id);
                    const found = employees.find((emp) => emp.id === id);
                    if (found) {
                      setMemberName(found.name);
                      if (isValidEmail(found.email)) setMemberEmail(found.email);
                    }
                  }}
                  className={inputCls}
                >
                  <option value="">Manual entry</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Email address *</label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingMember)}
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="staff@example.com"
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Display name *</label>
                  <input
                    type="text"
                    required
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Role</label>
                  <select
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value)}
                    className={inputCls}
                  >
                    {availableRoleNames.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!editingMember && (
                <div className="space-y-3 pt-1 border-t border-slate-200 dark:border-slate-800">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer pt-2">
                    <input
                      type="checkbox"
                      checked={createPasswordLogin}
                      onChange={(e) => setCreatePasswordLogin(e.target.checked)}
                      className="w-4 h-4 rounded accent-blue-700"
                    />
                    <span>Create email & password login</span>
                  </label>
                  {createPasswordLogin && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          Initial password * (min 6 chars)
                        </label>
                        <button
                          type="button"
                          onClick={generateTempPassword}
                          className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                        >
                          <KeyRound className="w-3 h-3" /> Generate
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showMemberPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={memberPassword}
                          onChange={(e) => setMemberPassword(e.target.value)}
                          placeholder="Set staff password"
                          className={`${inputCls} pr-10 font-mono`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowMemberPassword((s) => !s)}
                          aria-label={showMemberPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          {showMemberPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {editingMember && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={memberActive}
                    onChange={(e) => setMemberActive(e.target.checked)}
                    className="w-4 h-4 rounded accent-blue-700"
                  />
                  <span>Account active (uncheck to revoke app access immediately)</span>
                </label>
              )}

              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={saving} className={btnPrimaryCls}>
                  {saving
                    ? 'Saving...'
                    : editingMember
                    ? 'Update access'
                    : createPasswordLogin
                    ? 'Create staff account'
                    : 'Grant access'}
                </button>
                {editingMember && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMember(null);
                      setMemberEmail('');
                      setMemberName('');
                      setMemberEmpId('');
                      setMemberActive(true);
                      setMemberPassword('');
                    }}
                    className={btnSecondaryCls}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <div className={`${cardCls} overflow-hidden`}>
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Authorized users ({members.length})
                </h3>
              </div>
              {members.length === 0 ? (
                <p className="px-5 py-8 text-xs text-slate-500 dark:text-slate-400">
                  Only the primary Admin account currently has access. Create Staff or Manager logins on the left.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {members.map((m) => {
                    const linkedEmp = m.employeeId
                      ? employees.find((emp) => emp.id === m.employeeId)
                      : undefined;
                    const emailMismatch =
                      Boolean(linkedEmp) &&
                      linkedEmp!.email.trim().toLowerCase() !== m.email.trim().toLowerCase();
                    return (
                    <div
                      key={m.email}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {m.displayName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {m.email} · {m.role} · {m.active ? 'Active' : 'Disabled'}
                          {m.authUid ? ' · Password login' : ''}
                        </p>
                        {emailMismatch && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                            Linked employee ({linkedEmp!.name}) email doesn&apos;t match yet — click Sync email.
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0 flex-wrap">
                        {emailMismatch && linkedEmp && (
                          <button
                            type="button"
                            onClick={async () => {
                              await saveEmployee(
                                {
                                  code: linkedEmp.code,
                                  name: linkedEmp.name,
                                  role: linkedEmp.role,
                                  dept: linkedEmp.dept,
                                  email: m.email.trim().toLowerCase(),
                                  phone: linkedEmp.phone,
                                  salary: linkedEmp.salary,
                                  workStart: linkedEmp.workStart,
                                  workEnd: linkedEmp.workEnd,
                                  weekOffLimit: linkedEmp.weekOffLimit,
                                  attendanceEnabled: linkedEmp.attendanceEnabled,
                                  joiningDate: linkedEmp.joiningDate,
                                  status: linkedEmp.status,
                                },
                                linkedEmp.id
                              );
                              showToast(`Synced email to ${linkedEmp.name}.`, 'success');
                            }}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                          >
                            Sync email
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSendResetLink(m.email)}
                          title="Send password reset email"
                          className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Reset pwd
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMember(m);
                            setMemberEmail(m.email);
                            setMemberName(m.displayName);
                            setMemberRole(m.role);
                            setMemberEmpId(m.employeeId || '');
                            setMemberActive(Boolean(m.active));
                            setMemberPassword('');
                          }}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteMemberTarget(m)}
                          className={btnDangerGhostCls}
                          aria-label="Remove member"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Permissions */}
      {sub === 'perm' && (
        <div className="space-y-4 max-w-3xl">
          <div className={`${cardCls} p-4`}>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Admin</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Full access to all modules including Settings, Payroll payouts, and Team Access.
            </p>
          </div>

          {effectiveRoles.map((rc) => (
            <div key={rc.id} className={`${cardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {rc.name}
                </h3>
                {rc.id !== 'manager' && rc.id !== 'staff' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteRoleConfig(rc.id);
                      showToast(`Role "${rc.name}" deleted.`, 'info');
                    }}
                    className={btnDangerGhostCls}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {TAB_DEFS.filter((t) => t.id !== 'set').map((t) => (
                  <label
                    key={t.id}
                    className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={rc.allowedTabs.includes(t.id)}
                      onChange={() =>
                        handleToggleRoleTab(rc.id, rc.name, rc.allowedTabs, t.id)
                      }
                      className="w-4 h-4 rounded accent-blue-700"
                    />
                    <span>{t.label}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}

          <form onSubmit={handleAddRole} className={`${cardCls} p-4 flex gap-2`}>
            <input
              type="text"
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="New role name (e.g. Supervisor)"
              className={inputCls}
            />
            <button type="submit" className={btnPrimaryCls}>
              <Plus className="w-4 h-4" /> Add role
            </button>
          </form>
        </div>
      )}

      {/* Backup / Restore */}
      {sub === 'backup' && (
        <div className="space-y-5 max-w-3xl">
          <div className={`${cardCls} p-5 border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 space-y-3`}>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Restore attached backup (hr-backup-2026-12-29)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Replace existing HR records with your uploaded backup: 11 employees, 231 attendance logs, 9 leave requests, 6 advances, plus iBionic settings &amp; logo. Team Access logins stay safe.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLoadAttachedBackup}
              className={btnPrimaryCls}
            >
              <Upload className="w-4 h-4" /> Load &amp; replace with backup
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className={`${cardCls} p-5 space-y-3`}>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Download backup
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Export all employees, attendance, leave, holidays, expenses, payroll statuses, candidates, and settings into one JSON file.
              </p>
              <button
                type="button"
                onClick={() => {
                  downloadJsonFile(`ibionic-hr-backup-${getLocalToday()}.json`, exportBackupPayload());
                  showToast('Backup JSON downloaded.', 'success');
                }}
                className={btnPrimaryCls}
              >
                <Download className="w-4 h-4" /> Download backup
              </button>
            </div>

            <div className={`${cardCls} p-5 space-y-3`}>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Restore backup file
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload either a backup from this app or an old HTML app JSON backup.
              </p>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreReplaceAll}
                  onChange={(e) => setRestoreReplaceAll(e.target.checked)}
                  className="w-4 h-4 rounded accent-blue-700"
                />
                <span>Replace all existing data before importing</span>
              </label>
              <label className={`${btnSecondaryCls} cursor-pointer w-fit`}>
                <Upload className="w-4 h-4" />
                <span>Choose backup file</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => {
                    handlePickRestoreFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteMemberTarget)}
        title={`Remove ${deleteMemberTarget?.displayName || 'member'}?`}
        description="They will immediately lose access to the HR workspace."
        confirmLabel="Remove access"
        destructive
        onCancel={() => setDeleteMemberTarget(null)}
        onConfirm={async () => {
          if (!deleteMemberTarget) return;
          await deleteMember(deleteMemberTarget.email);
          showToast('Access removed.', 'info');
          setDeleteMemberTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title={restoreReplaceAll ? 'Replace all existing data?' : 'Restore backup data?'}
        description={
          restoreReplaceAll
            ? `This will DELETE existing employees, attendance, leaves, expenses, holidays, candidates, and regularizations, then import ${pendingRestore?.employees.length || 0} employee(s), ${pendingRestore?.attendance.length || 0} attendance log(s), ${pendingRestore?.leaves.length || 0} leave(s), and ${pendingRestore?.expenses.length || 0} expense(s). Team Access logins are kept safe.`
            : `This backup contains ${pendingRestore?.employees.length || 0} employee(s) and ${pendingRestore?.attendance.length || 0} attendance record(s). Matching documents will be overwritten.`
        }
        confirmLabel={restoring ? 'Restoring...' : restoreReplaceAll ? 'Replace all data' : 'Restore backup'}
        destructive={restoreReplaceAll}
        onCancel={() => !restoring && setPendingRestore(null)}
        onConfirm={async () => {
          if (!pendingRestore || restoring) return;
          setRestoring(true);
          try {
            await restoreBackupPayload(pendingRestore, { replaceAll: restoreReplaceAll });
            showToast(
              restoreReplaceAll
                ? 'All data replaced with backup successfully.'
                : 'Backup restored to cloud database.',
              'success'
            );
          } catch {
            showToast('Could not restore backup.', 'error');
          } finally {
            setRestoring(false);
            setPendingRestore(null);
          }
        }}
      />
    </div>
  );
}
