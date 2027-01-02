import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/src/lib/supabase';
import type { UserProfile, UserSettings } from '@/src/types';
import { DEFAULT_USER_SETTINGS } from '@/src/types';
import { useTheme } from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  settings: UserSettings;
  authReady: boolean;
  isAdmin: boolean;
  isBootstrappedAdmin: boolean;
  needsEmailVerification: boolean;
  recoveryMode: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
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

interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  photo_url: string | null;
  role: 'user' | 'admin' | 'super_admin';
  job_title: string | null;
  organization: string | null;
  settings: UserSettings | null;
  created_at: string;
  updated_at: string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapProfile(row: ProfileRow): UserProfile {
  return {
    uid: row.id,
    email: row.email,
    displayName: row.display_name,
    photoURL: row.photo_url ?? undefined,
    role: row.role,
    jobTitle: row.job_title ?? undefined,
    organization: row.organization ?? undefined,
    settings: row.settings ?? DEFAULT_USER_SETTINGS,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function authError(error: unknown): Error {
  const message = error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  if (/invalid login credentials/i.test(message)) return new Error('Invalid email or password.');
  if (/already registered|user already registered/i.test(message)) {
    return new Error('An account with this email already exists.');
  }
  if (/email not confirmed/i.test(message)) {
    return new Error('Please verify your email address before signing in.');
  }
  return new Error(message);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);

  const loadProfile = useCallback(async (currentUser: User) => {
    const { data, error } = await getSupabaseClient()
      .from('profiles')
      .select('*')
      .eq('id', currentUser.id)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error('Your profile was not created. Apply the Supabase database migration and try again.');
    }

    const nextProfile = mapProfile(data as ProfileRow);
    setProfile(nextProfile);
    if (nextProfile.settings?.theme) setTheme(nextProfile.settings.theme);
  }, [setTheme]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    let active = true;

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) console.error('Supabase session restore failed:', error.message);
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      if (event === 'SIGNED_OUT') setRecoveryMode(false);
      setUser(session?.user ?? null);
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    if (!user) {
      setProfile(null);
      return;
    }

    setProfile(null);
    void loadProfile(user).catch((error: unknown) => {
      if (active) console.error('Failed to load Supabase profile:', error);
    });

    return () => {
      active = false;
    };
  }, [user, loadProfile]);

  const signInWithGoogle = useCallback(async () => {
    try {
      const { error } = await getSupabaseClient().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) throw error;
    } catch (error) {
      throw authError(error);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    try {
      const { error } = await getSupabaseClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
    } catch (error) {
      throw authError(error);
    }
  }, []);

  const registerWithEmail = useCallback(async (
    displayName: string,
    email: string,
    password: string
  ) => {
    try {
      const { error } = await getSupabaseClient().auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName.trim().slice(0, 120),
            full_name: displayName.trim().slice(0, 120),
          },
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) throw error;
    } catch (error) {
      throw authError(error);
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
    } catch (error) {
      throw authError(error);
    }
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw authError(error);

    // Close the recovery session so the user signs in with the new password.
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) throw authError(signOutError);
    setRecoveryMode(false);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!user?.email) return;
    const { error } = await getSupabaseClient().auth.resend({
      type: 'signup',
      email: user.email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw authError(error);
  }, [user?.email]);

  const refreshAuthUser = useCallback(async () => {
    const { data, error } = await getSupabaseClient().auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error('Your session has expired. Please sign in again.');
    setUser(data.user);
    await loadProfile(data.user);
  }, [loadProfile]);

  const logout = useCallback(async () => {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) throw error;
  }, []);

  const updateUserProfile = useCallback(async (updates: {
    displayName: string;
    jobTitle?: string;
    organization?: string;
  }) => {
    const supabase = getSupabaseClient();
    if (!user) throw new Error('Not signed in.');
    if (!user.email_confirmed_at) {
      throw new Error('Please verify your email address before updating your profile.');
    }

    const displayName = updates.displayName.trim().slice(0, 120);
    const jobTitle = (updates.jobTitle ?? '').trim().slice(0, 120);
    const organization = (updates.organization ?? '').trim().slice(0, 120);

    const { error: authUpdateError } = await supabase.auth.updateUser({
      data: { display_name: displayName, full_name: displayName },
    });
    if (authUpdateError) throw authUpdateError;

    const { data, error } = await supabase
      .from('profiles')
      .update({
        display_name: displayName,
        job_title: jobTitle,
        organization,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)
      .select('*')
      .single();

    if (error) throw error;
    setProfile(mapProfile(data as ProfileRow));
  }, [user]);

  const settings: UserSettings = useMemo(() => ({
    ...DEFAULT_USER_SETTINGS,
    ...(profile?.settings ?? {}),
  }), [profile?.settings]);

  const updateUserSettings = useCallback(async (partial: Partial<UserSettings>) => {
    if (!user) return;

    const nextSettings: UserSettings = {
      ...DEFAULT_USER_SETTINGS,
      ...(profile?.settings ?? {}),
      ...partial,
    };

    const { data, error } = await getSupabaseClient()
      .from('profiles')
      .update({
        settings: nextSettings,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)
      .select('*')
      .single();

    if (error) throw error;

    const nextProfile = mapProfile(data as ProfileRow);
    setProfile(nextProfile);
    if (partial.theme) setTheme(partial.theme);
  }, [profile?.settings, setTheme, user]);

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';
  const isBootstrappedAdmin = profile?.role === 'super_admin';
  const needsEmailVerification = Boolean(user && !user.email_confirmed_at);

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
        recoveryMode,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        requestPasswordReset,
        updatePassword,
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
