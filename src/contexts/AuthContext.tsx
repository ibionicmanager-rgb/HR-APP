import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  sendUserPasswordReset,
  testConnection,
} from '../lib/firebase';
import { MemberAccess, RoleConfig, TabId } from '../types/hr';
import { DEFAULT_ROLE_CONFIGS } from '../lib/hrLogic';

export function mapAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your Admin.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password login is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password).';
    case 'auth/email-already-in-use':
      return 'This email already has a Firebase login account.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return '';
    default:
      return error instanceof Error ? error.message : 'Sign-in failed.';
  }
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  memberDoc: MemberAccess | null;
  effectiveRole: string | null;
  isAdmin: boolean;
  isManager: boolean;
  isAuthorized: boolean;
  needsEmailVerification: boolean;
  accessError: string | null;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  sendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  canAccessTab: (tab: TabId, roleConfigs: RoleConfig[]) => boolean;
  refreshMembership: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [memberDoc, setMemberDoc] = useState<MemberAccess | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [, setAuthRevision] = useState(0);

  const loadMembership = useCallback(async (u: User | null) => {
    setAccessError(null);
    if (!u || !u.email) {
      setMemberDoc(null);
      return;
    }
    const emailLower = u.email.trim().toLowerCase();
    try {
      const snap = await getDoc(doc(db, 'members', emailLower));
      if (snap.exists()) {
        setMemberDoc(snap.data() as MemberAccess);
      } else {
        setMemberDoc(null);
      }
    } catch (error) {
      console.error('Membership lookup error:', error);
      setMemberDoc(null);
    }
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      await loadMembership(u);
      setAuthReady(true);
    });
    return unsub;
  }, [loadMembership]);

  const userEmailLower = user?.email?.trim().toLowerCase() || '';
  const isBootstrappedAdmin =
    Boolean(user?.emailVerified) && userEmailLower === BOOTSTRAPPED_ADMIN_EMAIL;

  const isUidBoundMember =
    Boolean(user?.uid) &&
    Boolean(memberDoc?.active) &&
    Boolean(memberDoc?.authUid) &&
    memberDoc?.authUid === user?.uid;

  const isVerifiedMember = Boolean(user?.emailVerified) && Boolean(memberDoc?.active);
  const isActiveMember = isUidBoundMember || isVerifiedMember;

  const needsEmailVerification =
    Boolean(user) && !user?.emailVerified && !isUidBoundMember;

  const effectiveRole: string | null = isBootstrappedAdmin
    ? 'Admin'
    : isActiveMember
    ? memberDoc?.role || 'Staff'
    : null;

  const isAdmin = effectiveRole?.toLowerCase() === 'admin';
  const isManager = isAdmin || effectiveRole?.toLowerCase() === 'manager';
  const isAuthorized = Boolean(effectiveRole);

  const canAccessTab = useCallback(
    (tab: TabId, roleConfigs: RoleConfig[]) => {
      if (!effectiveRole) return false;
      if (effectiveRole.toLowerCase() === 'admin') {
        if (tab === 'task-my' || tab === 'task-report') return false;
        return true;
      }
      if (tab === 'set') return false;
      if (effectiveRole.toLowerCase() === 'manager') {
        if (tab === 'task-my' || tab === 'task-report') return false;
        if (tab === 'task-assign' || tab === 'task-all' || tab === 'task-review') return true;
      } else if (tab === 'task-assign' || tab === 'task-all' || tab === 'task-review') {
        return false;
      }
      const source = roleConfigs.length > 0 ? roleConfigs : DEFAULT_ROLE_CONFIGS;
      const match = source.find(
        (r) => r.name.toLowerCase() === effectiveRole.toLowerCase()
      );
      if (match) {
        if (match.allowedTabs.includes(tab)) return true;
        if (tab === 'reg') {
          return match.allowedTabs.includes('att') || match.allowedTabs.includes('leave');
        }
        if (tab === 'task-my' || tab === 'task-report') {
          return match.allowedTabs.includes('att') || match.allowedTabs.includes('leave');
        }
        return false;
      }
      const fallback = DEFAULT_ROLE_CONFIGS.find(
        (r) => r.name.toLowerCase() === effectiveRole.toLowerCase()
      );
      return fallback
        ? fallback.allowedTabs.includes(tab)
        : ['att', 'leave', 'reg', 'task-my', 'task-report'].includes(tab);
    },
    [effectiveRole]
  );

  const loginWithGoogle = useCallback(async () => {
    setAccessError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = mapAuthError(error);
      if (msg) setAccessError(msg);
    }
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setAccessError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    } catch (error) {
      const msg = mapAuthError(error);
      if (msg) setAccessError(msg);
      throw new Error(msg || 'Sign-in failed.');
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendUserPasswordReset(email);
  }, []);

  const sendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setMemberDoc(null);
    setAccessError(null);
  }, []);

  const refreshMembership = useCallback(async () => {
    if (auth.currentUser) {
      try {
        await auth.currentUser.reload();
        await auth.currentUser.getIdToken(true);
      } catch {
        // ignore reload failure
      }
      setUser(auth.currentUser);
      setAuthRevision((n) => n + 1);
    }
    await loadMembership(auth.currentUser);
  }, [loadMembership]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        memberDoc,
        effectiveRole,
        isAdmin,
        isManager,
        isAuthorized,
        needsEmailVerification,
        accessError,
        loginWithGoogle,
        loginWithEmail,
        sendPasswordReset,
        sendVerification,
        logout,
        canAccessTab,
        refreshMembership,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
