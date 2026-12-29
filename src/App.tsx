import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  ClipboardEdit,
  ClipboardPlus,
  Clock,
  Eye,
  EyeOff,
  FileBarChart2,
  FileUp,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  ReceiptIndianRupee,
  Settings,
  SunMedium,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  labelCls,
  ThemeToggle,
  ToastProvider,
} from './components/UiPrimitives';
import { formatDDMMYYYY, getDayShort, getLocalToday } from './lib/dates';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { HrDataProvider, useHrData } from './contexts/HrDataContext';
import { TAB_DEFS } from './lib/hrLogic';
import { TabId } from './types/hr';
import { DashboardView } from './components/views/DashboardView';
import { EmployeesView } from './components/views/EmployeesView';
import { AttendanceView } from './components/views/AttendanceView';
import { EditAttendanceView } from './components/views/EditAttendanceView';
import { LeaveView } from './components/views/LeaveView';
import { RegularizationView } from './components/views/RegularizationView';
import { HolidaysView } from './components/views/HolidaysView';
import { ExpensesView } from './components/views/ExpensesView';
import { PayrollView } from './components/views/PayrollView';
import { HiringView } from './components/views/HiringView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsView } from './components/views/SettingsView';
import { AssignTaskView } from './components/views/tasks/AssignTaskView';
import { AllTasksView } from './components/views/tasks/AllTasksView';
import { ReviewTaskReportView } from './components/views/tasks/ReviewTaskReportView';
import { MyTasksView } from './components/views/tasks/MyTasksView';
import { ReportTaskView } from './components/views/tasks/ReportTaskView';

const TAB_ICONS: Record<TabId, React.ComponentType<{ className?: string }>> = {
  dash: LayoutDashboard,
  att: CalendarCheck,
  aed: ClipboardEdit,
  leave: CalendarDays,
  reg: Clock,
  hol: SunMedium,
  'task-assign': ClipboardPlus,
  'task-all': ListTodo,
  'task-review': ClipboardCheck,
  'task-my': CheckSquare,
  'task-report': FileUp,
  emp: Users,
  rec: UserPlus,
  exp: ReceiptIndianRupee,
  pay: Wallet,
  rep: FileBarChart2,
  set: Settings,
};

function useTheme() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ibi-hr-theme');
      if (saved) return saved === 'dark';
    } catch {
      // ignore storage errors
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('ibi-hr-theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  return { dark, toggle: () => setDark((d) => !d) };
}

function WorkspaceShell() {
  const { dark, toggle } = useTheme();
  const {
    user,
    authReady,
    isAuthorized,
    needsEmailVerification,
    effectiveRole,
    accessError,
    loginWithGoogle,
    loginWithEmail,
    sendPasswordReset,
    sendVerification,
    logout,
    canAccessTab,
    refreshMembership,
  } = useAuth();
  const { settings, roleConfigs, leaves, regularizations, tasks } = useHrData();
  const pendingLeaveCount = useMemo(
    () => leaves.filter((l) => l.status === 'Pending').length,
    [leaves]
  );
  const pendingRegCount = useMemo(
    () => regularizations.filter((r) => r.status === 'Pending').length,
    [regularizations]
  );
  const pendingTaskReviewCount = useMemo(
    () => tasks.filter((t) => t.status === 'Waiting for Review').length,
    [tasks]
  );
  const myActiveTaskCount = useMemo(
    () => tasks.filter((t) => t.status === 'Pending' || t.status === 'In Progress').length,
    [tasks]
  );
  const readyReportTaskCount = useMemo(
    () => tasks.filter((t) => t.status === 'In Progress' && t.readyForReport).length,
    [tasks]
  );

  const [activeTab, setActiveTab] = useState<TabId>('dash');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Sign-in form state
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [localAuthError, setLocalAuthError] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  const visibleTabs = useMemo(
    () => TAB_DEFS.filter((t) => canAccessTab(t.id, roleConfigs)),
    [canAccessTab, roleConfigs]
  );

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [visibleTabs, activeTab]);

  // Loading auth gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="w-full max-w-sm space-y-3 animate-pulse">
          <div className="h-8 w-36 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-4 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
        </div>
      </div>
    );
  }

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthNotice(null);
    setLocalAuthError(null);
    if (!emailInput.trim() || !passwordInput) {
      setLocalAuthError('Enter your email and password.');
      return;
    }
    setAuthBusy(true);
    try {
      await loginWithEmail(emailInput, passwordInput);
      setPasswordInput('');
    } catch (err) {
      setLocalAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthNotice(null);
    setLocalAuthError(null);
    const clean = emailInput.trim().toLowerCase();
    if (!clean) {
      setLocalAuthError('Enter your email address first to receive a reset link.');
      return;
    }
    setAuthBusy(true);
    try {
      await sendPasswordReset(clean);
      setAuthNotice(`Password reset link sent to ${clean}. Check your inbox (and spam folder).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not send reset email.';
      setLocalAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyNotice(null);
    setVerifyBusy(true);
    try {
      await sendVerification();
      setVerifyNotice('Verification email sent. Click the link in your inbox, then tap Check again.');
    } catch (err) {
      setVerifyNotice(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setVerifyBusy(false);
    }
  };

  // Signed-out screen (2-column executive split)
  if (!user) {
    const displayedError = localAuthError || accessError;
    return (
      <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#f4f6f9] dark:bg-[#090d16]">
        {/* Brand showcase column */}
        <div className="hidden lg:flex lg:col-span-5 xl:col-span-6 relative flex-col justify-between bg-[#0f172a] text-white p-12 overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)',
              backgroundSize: '48px 48px',
            }}
          />
          <div className="relative flex items-center gap-3">
            {settings.logoDataUrl ? (
              <img
                src={settings.logoDataUrl}
                alt="iBionic HR logo"
                className="h-9 w-9 rounded-lg object-contain bg-white p-1 shrink-0"
              />
            ) : (
              <span className="h-9 w-9 rounded-lg bg-white text-slate-900 font-bold text-sm inline-flex items-center justify-center shrink-0">
                iB
              </span>
            )}
            <span className="text-lg font-semibold tracking-tight whitespace-nowrap">
              {settings.companyName || 'iBionic HR'}
            </span>
          </div>

          <div className="relative max-w-md space-y-6">
            <h2 className="text-3xl xl:text-4xl font-semibold tracking-tight leading-[1.18] text-white">
              Clear workforce operations for your team.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Manage daily attendance, leave and regularization approvals, expenses, and payroll from one unified workspace.
            </p>
            <div className="grid grid-cols-1 gap-3 pt-4 border-t border-white/10 text-sm text-slate-200">
              <div className="flex items-center justify-between gap-4 py-1">
                <span className="text-slate-400">Daily Ops</span>
                <span className="font-medium">Attendance, Leave &amp; Regularization</span>
              </div>
              <div className="flex items-center justify-between gap-4 py-1 border-t border-white/10">
                <span className="text-slate-400">Access Control</span>
                <span className="font-medium">Admin, Manager &amp; Staff roles</span>
              </div>
              <div className="flex items-center justify-between gap-4 py-1 border-t border-white/10">
                <span className="text-slate-400">Finance</span>
                <span className="font-medium">Advances, Payroll &amp; Payslips</span>
              </div>
            </div>
          </div>

          <p className="relative text-xs text-slate-500">
            {settings.companyName || 'iBionic HR'} · Workforce Management
          </p>
        </div>

        {/* Sign-in form column */}
        <div className="lg:col-span-7 xl:col-span-6 flex flex-col">
          <div className="flex items-center justify-between lg:justify-end p-5 lg:p-6">
            <div className="flex lg:hidden items-center gap-2.5">
              {settings.logoDataUrl ? (
                <img
                  src={settings.logoDataUrl}
                  alt="iBionic HR logo"
                  className="h-8 w-8 rounded-lg object-contain bg-white p-0.5 shrink-0 border border-slate-200"
                />
              ) : (
                <span className="h-8 w-8 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-bold text-xs inline-flex items-center justify-center shrink-0">
                  iB
                </span>
              )}
              <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {settings.companyName || 'iBionic HR'}
              </span>
            </div>
            <ThemeToggle dark={dark} onToggle={toggle} />
          </div>

          <div className="flex-1 flex items-center justify-center px-6 pb-16">
            <div className="max-w-sm w-full">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  Sign in
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Use your Admin or Staff credentials to access {settings.companyName || 'iBionic HR'}.
                </p>
              </div>

              <form onSubmit={handleEmailSignIn} className="mt-7 space-y-4">
                <div>
                  <label className={labelCls}>Email address</label>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@example.com"
                    className={inputCls}
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={authBusy}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline disabled:opacity-50"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Enter password"
                      className={`${inputCls} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {displayedError && (
                  <p className="text-xs text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3 py-2.5 rounded-lg">
                    {displayedError}
                  </p>
                )}
                {authNotice && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-3 py-2.5 rounded-lg">
                    {authNotice}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className={`${btnPrimaryCls} w-full py-2.5`}
                >
                  {authBusy ? 'Signing in...' : 'Sign in'}
                </button>
              </form>

              <div className="my-5 flex items-center gap-3">
                <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-400 dark:text-slate-500">or</span>
                <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
              </div>

              <button
                type="button"
                onClick={loginWithGoogle}
                disabled={authBusy}
                className={`${btnSecondaryCls} w-full py-2.5`}
              >
                Continue with Google
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Signed-in but not yet allowlisted or verified
  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
        <div className="flex justify-end p-5">
          <ThemeToggle dark={dark} onToggle={toggle} />
        </div>
        <div className="flex-1 flex items-center justify-center px-6 pb-16">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-4">
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {needsEmailVerification ? 'Verify your email' : 'Access pending'}
            </h1>
            {needsEmailVerification ? (
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Signed in as <strong className="text-slate-900 dark:text-slate-200">{user.email}</strong>. Please verify your email address before accessing HR data.
              </p>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Signed in as <strong className="text-slate-900 dark:text-slate-200">{user.email}</strong>. Ask your Admin to add or activate this account under Settings → Team Access.
              </p>
            )}
            {verifyNotice && (
              <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 rounded-lg">
                {verifyNotice}
              </p>
            )}
            {accessError && (
              <p className="text-xs text-rose-700 dark:text-rose-400">{accessError}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {needsEmailVerification && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={verifyBusy}
                  className={btnPrimaryCls}
                >
                  {verifyBusy ? 'Sending...' : 'Send verification email'}
                </button>
              )}
              <button
                type="button"
                onClick={refreshMembership}
                className={needsEmailVerification ? btnSecondaryCls : btnPrimaryCls}
              >
                Check again
              </button>
              <button type="button" onClick={logout} className={btnSecondaryCls}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const currentTabMeta = visibleTabs.find((t) => t.id === activeTab);
  const todayIso = getLocalToday();

  const navGroups = ['Overview', 'Daily Ops', 'Tasks', 'People', 'Finance', 'System'];
  const renderNav = (onPick?: () => void) => (
    <div className="flex flex-col h-full bg-[#0f172a] dark:bg-[#060911] text-slate-200">
      <div className="h-14 px-5 border-b border-white/[0.08] flex items-center gap-2.5 shrink-0">
        {settings.logoDataUrl ? (
          <img
            src={settings.logoDataUrl}
            alt=""
            className="h-7 w-7 rounded-md object-contain bg-white p-0.5 shrink-0"
          />
        ) : (
          <span className="h-7 w-7 rounded-md bg-white text-slate-900 font-bold text-xs inline-flex items-center justify-center shrink-0">
            iB
          </span>
        )}
        <span className="text-[15px] font-semibold tracking-tight text-white truncate">
          {settings.companyName || 'iBionic HR'}
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => {
          const items = visibleTabs.filter((t) => t.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="space-y-0.5">
              <p className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-400">
                {group}
              </p>
              {items.map((item) => {
                const Icon = TAB_ICONS[item.id];
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      onPick?.();
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium rounded-lg transition-colors duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-white/[0.12] text-white'
                        : 'text-slate-300/80 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    {item.id === 'reg' && pendingRegCount > 0 && (
                      <span className="text-xs font-mono tabular-nums font-semibold text-amber-300">
                        {pendingRegCount}
                      </span>
                    )}
                    {item.id === 'leave' && pendingLeaveCount > 0 && (
                      <span className="text-xs font-mono tabular-nums font-semibold text-amber-300">
                        {pendingLeaveCount}
                      </span>
                    )}
                    {item.id === 'task-review' && pendingTaskReviewCount > 0 && (
                      <span className="text-xs font-mono tabular-nums font-semibold text-amber-300">
                        {pendingTaskReviewCount}
                      </span>
                    )}
                    {item.id === 'task-my' && myActiveTaskCount > 0 && (
                      <span className="text-xs font-mono tabular-nums font-semibold text-blue-300">
                        {myActiveTaskCount}
                      </span>
                    )}
                    {item.id === 'task-report' && readyReportTaskCount > 0 && (
                      <span className="text-xs font-mono tabular-nums font-semibold text-amber-300">
                        {readyReportTaskCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/[0.08] space-y-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-white/10 text-white text-[11px] font-semibold inline-flex items-center justify-center shrink-0 select-none">
            {(user.displayName || user.email || '?').slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {user.displayName || user.email}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {effectiveRole} · {user.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.08] transition-colors duration-150"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f6f9] dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen border-r border-slate-900/10 dark:border-slate-800/80">
        {renderNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10 shadow-xl">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-3 p-1.5 rounded-lg text-slate-300 hover:bg-white/10 z-20"
            >
              <X className="w-4 h-4" />
            </button>
            {renderNav(() => setMobileNavOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-4 lg:px-8 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/85 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                {settings.companyName || 'iBionic HR'}
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentTabMeta?.label || 'Dashboard'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
              {getDayShort(todayIso)}, {formatDDMMYYYY(todayIso)}
            </span>
            <PWAInstallButton />
            <ThemeToggle dark={dark} onToggle={toggle} />
          </div>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-7 max-w-[1400px] w-full mx-auto">
          {activeTab === 'dash' && <DashboardView onNavigate={setActiveTab} />}
          {activeTab === 'emp' && <EmployeesView />}
          {activeTab === 'att' && (
            <AttendanceView onOpenRegularization={() => setActiveTab('reg')} />
          )}
          {activeTab === 'aed' && <EditAttendanceView />}
          {activeTab === 'leave' && <LeaveView />}
          {activeTab === 'reg' && <RegularizationView />}
          {activeTab === 'hol' && <HolidaysView />}
          {activeTab === 'task-assign' && <AssignTaskView />}
          {activeTab === 'task-all' && <AllTasksView />}
          {activeTab === 'task-review' && <ReviewTaskReportView />}
          {activeTab === 'task-my' && (
            <MyTasksView onOpenReportTask={() => setActiveTab('task-report')} />
          )}
          {activeTab === 'task-report' && <ReportTaskView />}
          {activeTab === 'exp' && <ExpensesView />}
          {activeTab === 'pay' && <PayrollView />}
          {activeTab === 'rec' && <HiringView />}
          {activeTab === 'rep' && <ReportsView />}
          {activeTab === 'set' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <HrDataProvider>
            <WorkspaceShell />
          </HrDataProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
