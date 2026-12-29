import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import { AuthHeroPreview } from '@/src/components/auth/AuthHeroPreview';
import { Logo } from '@/src/components/ui/Logo';
import { useAuth } from '@/src/context/AuthContext';
import { useTheme } from '@/src/context/ThemeContext';
import { useToast } from '@/src/context/ToastContext';
import {
  forgotPasswordSchema,
  loginFormSchema,
  registerFormSchema,
} from '@/src/lib/validation';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

const BACKDROP_IMAGE = '/src/assets/images/auth_workspace_backdrop_1797778961796.jpg';
const GOOGLE_SIGN_IN_ENABLED = import.meta.env.VITE_ENABLE_GOOGLE_SIGN_IN === 'true';

export function AuthScreen() {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, requestPasswordReset, updatePassword, recoveryMode, user } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { toast } = useToast();

  const [mode, setMode] = useState<AuthMode>(recoveryMode ? 'reset' : 'login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setSuccessNotice(null);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccessNotice(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      toast({ title: 'Signed in successfully', variant: 'success' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);

    if (mode === 'login') {
      const parsed = loginFormSchema.safeParse({ email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Invalid login details.');
        return;
      }
      setSubmitting(true);
      try {
        await signInWithEmail(parsed.data.email, parsed.data.password);
        toast({ title: 'Welcome back to PITECH AI', variant: 'success' });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to sign in.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      const parsed = registerFormSchema.safeParse({
        displayName,
        email,
        password,
        confirmPassword,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Check your registration details.');
        return;
      }
      setSubmitting(true);
      try {
        await registerWithEmail(parsed.data.displayName, parsed.data.email, parsed.data.password);
        toast({
          title: 'Account created',
          description: 'A verification link has been sent to your email address.',
          variant: 'success',
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to create account.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'reset') {
      if (password.length < 8) {
        setError('Password must contain at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      try {
        await updatePassword(password);
        setPassword('');
        setConfirmPassword('');
        switchMode('login');
        setSuccessNotice('Your password has been updated. Sign in using your new password.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to update password.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      await requestPasswordReset(parsed.data.email);
      setSuccessNotice('If an account exists for that email, a password reset link has been sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-slate-100">
      {/* Left Interactive Showcase (~55% desktop width) */}
      <aside className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-slate-950 items-stretch">
        {!imgFailed ? (
          <img
            src={BACKDROP_IMAGE}
            alt="PITECH-AI intelligent workspace backdrop"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-35"
          />
        ) : null}
        <div
          className="absolute inset-0 bg-gradient-to-br from-slate-950 via-[#0B1426]/95 to-blue-950/90"
          aria-hidden="true"
        />
        <div
          className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-blue-600/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-24 right-10 h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex w-full flex-col justify-between p-10 xl:p-14 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="dark">
                <Logo size="md" />
              </div>
              <div>
                <p className="font-display text-lg font-bold tracking-tight">PITECH-AI</p>
                <p className="text-xs text-cyan-300/90">Intelligent AI Workspace</p>
              </div>
            </div>
          </div>

          <div className="my-auto space-y-6 max-w-2xl">
            <div className="space-y-3">
              <h1 className="font-display text-3xl xl:text-4xl font-bold tracking-tight leading-tight">
                Think smarter. Build better. Test with confidence.
              </h1>
              <p className="text-sm xl:text-base text-slate-300 leading-relaxed">
                Your intelligent companion for programming, engineering, technical research, debugging, and software quality assurance.
              </p>
            </div>

            <AuthHeroPreview />
          </div>

          <p className="text-xs text-slate-400">
            Your intelligent workspace for smarter engineering.
          </p>
        </div>
      </aside>

      {/* Right Authentication Card (~45% desktop width) */}
      <main className="lg:col-span-5 flex flex-col justify-between p-5 sm:p-8 lg:p-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:hidden">
            <Logo size="sm" />
            <span className="font-display text-base font-bold tracking-tight">PITECH-AI</span>
          </div>
          <div className="ml-auto">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{resolvedTheme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-6">
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0E1420] p-6 sm:p-8 shadow-xl shadow-slate-200/50 dark:shadow-black/40">
            <div className="mb-6">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {mode === 'login' && 'Welcome back'}
                {mode === 'register' && 'Create your account'}
                {mode === 'forgot' && 'Reset password'}
                {mode === 'reset' && 'Choose a new password'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                {mode === 'login' && 'Sign in to continue to your intelligent workspace.'}
                {mode === 'register' && 'Start building and researching with PITECH-AI.'}
                {mode === 'forgot' && 'Enter your email to receive a password reset link.'}
                {mode === 'reset' && 'Enter and confirm your new password.'}
              </p>
            </div>

            {mode !== 'forgot' && mode !== 'reset' && GOOGLE_SIGN_IN_ENABLED && (
              <>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={googleLoading || submitting}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80 disabled:opacity-60 transition-all cursor-pointer"
                >
                  {googleLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                  )}
                  <span>Continue with Google</span>
                </button>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span className="text-xs font-medium text-slate-400">or</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>
              </>
            )}

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {successNotice && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300"
              >
                {successNotice}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Full name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Kartik Singh"
                      required
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 pl-9 pr-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 transition-all"
                    />
                  </div>
                </div>
              )}

              {mode !== 'reset' && (
                <div>
                <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 pl-9 pr-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 transition-all"
                  />
                </div>
              </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Password
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 pl-9 pr-10 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {(mode === 'register' || mode === 'reset') && (
                <div>
                  <label htmlFor="auth-confirm" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Confirm password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-confirm"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 pl-9 pr-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 transition-all"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || googleLoading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 transition-all cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <span>
                      {mode === 'login' && 'Sign in'}
                      {mode === 'register' && 'Create account'}
                      {mode === 'forgot' && 'Send reset link'}
                      {mode === 'reset' && 'Update password'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {mode === 'login' && (
                <span>
                  New to PITECH-AI?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Create your account
                  </button>
                </span>
              )}
              {mode === 'register' && (
                <span>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                </span>
              )}
              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-400">
          PITECH-AI · Intelligent Engineering Workspace
        </p>
      </main>
    </div>
  );
}
