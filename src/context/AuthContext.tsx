import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, googleProvider } from '@/src/lib/firebase';
import { handleFirestoreError, OperationType } from '@/src/lib/firestoreError';
import { isValidSafeUrl } from '@/src/lib/utils';
import {
  DEFAULT_USER_SETTINGS,
  type UserProfile,
  type UserSettings,
} from '@/src/types';
import { useTheme } from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  settings: UserSettings;
  authReady: boolean;
  isAdmin: boolean;
  isBootstrappedAdmin: boolean;
  needsEmailVerification: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  logout: () => Promise<void>;
  updateUserProfile: (updates: {
    displayName: string;
    jobTitle?: string;
    organization?: string;
  }) => Promise<void>;
  updateUserSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters (8+ recommended).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled in Firebase Console yet. Enable it under Authentication > Sign-in method, or use Google Sign-In.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const isBootstrappedAdmin = Boolean(
    user && user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL
  );
  const needsEmailVerification = Boolean(user && !user.emailVerified);

  const loadOrCreateProfile = useCallback(
    async (firebaseUser: User) => {
      const userRef = doc(db, 'users', firebaseUser.uid);
      const bootstrapped =
        firebaseUser.emailVerified && firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL;

      // Check admin status from trusted admins collection or verified bootstrap email
      let adminFlag = bootstrapped;
      if (!adminFlag && firebaseUser.emailVerified) {
        try {
          const adminDoc = await getDoc(doc(db, 'admins', firebaseUser.uid));
          adminFlag = adminDoc.exists();
        } catch {
          adminFlag = false;
        }
      }
      setIsAdmin(adminFlag);

      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          if (data.settings?.theme) {
            setTheme(data.settings.theme);
          }
          return;
        }

        // Only write profile document when email is verified (enforced by firestore.rules)
        if (!firebaseUser.emailVerified) {
          setProfile({
            uid: firebaseUser.uid,
            displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User').slice(0, 120),
            email: firebaseUser.email || '',
            role: 'user',
            settings: DEFAULT_USER_SETTINGS,
          });
          return;
        }

        const safePhoto = isValidSafeUrl(firebaseUser.photoURL ?? undefined)
          ? firebaseUser.photoURL!.slice(0, 1000)
          : undefined;

        const displayName = (
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'User'
        ).slice(0, 120);

        const newProfilePayload: Record<string, unknown> = {
          uid: firebaseUser.uid,
          displayName,
          email: (firebaseUser.email || '').slice(0, 254),
          role: bootstrapped ? 'admin' : 'user',
          settings: DEFAULT_USER_SETTINGS,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (safePhoto) {
          newProfilePayload.photoURL = safePhoto;
        }

        await setDoc(userRef, newProfilePayload);
        setProfile({
          uid: firebaseUser.uid,
          displayName,
          email: firebaseUser.email || '',
          photoURL: safePhoto,
          role: bootstrapped ? 'admin' : 'user',
          settings: DEFAULT_USER_SETTINGS,
        });
      } catch (error) {
        if (firebaseUser.emailVerified) {
          handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
        }
      }
    },
    [setTheme]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          await loadOrCreateProfile(nextUser);
        } catch (err) {
          console.error('Failed to sync user profile:', err);
        }
      } else {
        setProfile(null);
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadOrCreateProfile]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const registerWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateFirebaseProfile(cred.user, { displayName: displayName.trim().slice(0, 120) });
        await sendEmailVerification(cred.user).catch(() => { });
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
    },
    []
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const refreshAuthUser = useCallback(async () => {
    if (!auth.currentUser) return;
    await reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
    setUser(auth.currentUser);
    await loadOrCreateProfile(auth.currentUser);
  }, [loadOrCreateProfile]);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const updateUserProfile = useCallback(
    async (updates: { displayName: string; jobTitle?: string; organization?: string }) => {
      if (!auth.currentUser) throw new Error('Not signed in.');
      if (!auth.currentUser.emailVerified) {
        throw new Error('Please verify your email address before updating your profile.');
      }

      const displayName = updates.displayName.trim().slice(0, 120);
      const jobTitle = (updates.jobTitle ?? '').trim().slice(0, 120);
      const organization = (updates.organization ?? '').trim().slice(0, 120);

      await updateFirebaseProfile(auth.currentUser, { displayName }).catch(() => { });

      const path = `users/${auth.currentUser.uid}`;
      try {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          displayName,
          jobTitle,
          organization,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev ? { ...prev, displayName, jobTitle, organization } : prev
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    []
  );

  const settings: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    ...(profile?.settings ?? {}),
  };

  const updateUserSettings = useCallback(
    async (partial: Partial<UserSettings>) => {
      if (partial.theme) {
        setTheme(partial.theme);
      }
      const nextSettings: UserSettings = {
        ...DEFAULT_USER_SETTINGS,
        ...(profile?.settings ?? {}),
        ...partial,
      };
      setProfile((prev) => (prev ? { ...prev, settings: nextSettings } : prev));

      if (!auth.currentUser || !auth.currentUser.emailVerified) {
        return;
      }

      const path = `users/${auth.currentUser.uid}`;
      try {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          settings: {
            theme: nextSettings.theme,
            notificationsEnabled: Boolean(nextSettings.notificationsEnabled),
            sendWithEnter: Boolean(nextSettings.sendWithEnter),
            autoTitleConversations: Boolean(nextSettings.autoTitleConversations),
            preferredModel: nextSettings.preferredModel.slice(0, 64),
            systemPrompt: nextSettings.systemPrompt.slice(0, 2000),
            voiceAutoSpeak: Boolean(nextSettings.voiceAutoSpeak),
            voiceURI: nextSettings.voiceURI.slice(0, 200),
            speechRate: Math.min(2.0, Math.max(0.5, Number(nextSettings.speechRate) || 1.0)),
          },
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [profile?.settings, setTheme]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        settings,
        authReady,
        isAdmin,
        isBootstrappedAdmin,
        needsEmailVerification,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        requestPasswordReset,
        resendVerificationEmail,
        refreshAuthUser,
        logout,
        updateUserProfile,
        updateUserSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
