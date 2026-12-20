import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Logo } from '@/src/components/ui/Logo';
import { useAuth } from '@/src/context/AuthContext';
import { useTheme } from '@/src/context/ThemeContext';
import { useToast } from '@/src/context/ToastContext';
import {
  forgotPasswordSchema,
  loginFormSchema,
  registerFormSchema,
} from '@/src/lib/validation';

type AuthMode = 'login' | 'register' | 'forgot';

const BACKDROP_IMAGE = '/src/assets/images/auth_workspace_backdrop_1797778961796.jpg';

export function AuthScreen() {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, requestPasswordReset } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { toast } = useToast();

  const [mode, setMode] = useState<AuthMode>('login');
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
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Left Architectural Visual Panel */}
      <aside className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 overflow-hidden bg-slate-900 items-stretch">
        {!imgFailed ? (
          <img
            src={BACKDROP_IMAGE}
            alt="Frosted architectural glass workspace backdrop"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/25"
          aria-hidden="true"
        />

        <div className="absolute inset-0 flex flex-col justify-between p-10 xl:p-14 text-white">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-950">
                <svg viewBox="0 0 24 24" className="h-[60%] w-[60%]" fill="none" aria-hidden="true">
                  <path
                    d="M5 4.5H13.25C16.4256 4.5 19 7.07436 19 10.25C19 13.4256 16.4256 16 13.25 16H9.5V19.5H5V4.5Z"
                    fill="currentColor"
                  />
                  <rect x="9.5" y="8.25" width="4.2" height="4" rx="1" fill="#2563EB" />
                </svg>
              </div>
              <span className="font-display text-lg font-bold tracking-tight">PITECH AI</span>
            </div>
          </div>

          <div className="max-w-lg">
            <h1 className="font-display text-3xl xl:text-4xl font-semibold tracking-tight leading-tight text-balance">
              Structured intelligence for engineering, research, and QA workflows.
            </h1>
            <p className="mt-4 text-sm xl:text-base text-slate-200/90 leading-relaxed">
              Context-aware Gemini conversations, private document analysis, browser voice interaction, and role-based usage analytics in one workspace.
            </p>
            <div className="mt-8 grid grid-cols-3 gap-6 border-t border-white/20 pt-6 text-xs text-slate-200">
              <div>
                <p className="font-display text-sm font-semibold text-white">Streaming Chat</p>
                <p className="mt-1 text-slate-300">Server-side Gemini with full context replay</p>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-white">Document QA</p>
                <p className="mt-1 text-slate-300">Validated PDF, DOCX, and TXT analysis</p>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-white">Verified Access</p>
                <p className="mt-1 text-slate-300">Owner-scoped rules and token auth</p>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="lg:col-span-7 xl:col-span-6 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <Logo size="md" />
          </div>
          <div className="ml-auto">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              {resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}
            </button>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md py-10">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {mode === 'login'
              ? 'Sign in to your workspace'
              : mode === 'register'
                ? 'Create your account'
                : 'Reset your password'}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {mode === 'login'
              ? 'Access your saved conversations, documents, and preferences.'
              : mode === 'register'
                ? 'Start using PITECH AI with private, synced conversation history.'
                : 'Enter your account email to receive a password reset link.'}
          </p>

          {mode !== 'forgot' && (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || submitting}
                className="mt-7 flex h-11 w-full items-center justify-center gap-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {googleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                )}
                Continue with Google
              </button>

              <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span>or continue with email</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300 leading-relaxed"
            >
              {error}
            </div>
          )}

          {successNotice && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed"
            >
              {successNotice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ada Lovelace"
                  className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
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
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                    className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] pl-3.5 pr-10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {mode === 'login'
                      ? 'Sign in'
                      : mode === 'register'
                        ? 'Create account'
                        : 'Send reset link'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 text-center text-xs text-slate-600 dark:text-slate-400">
            {mode === 'login' ? (
              <>
                New to PITECH AI?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800/80 pt-4 text-xs text-slate-500 dark:text-slate-400">
          <span>PITECH AI · PITECHPEDIA</span>
          <span>Secured by Firebase Authentication</span>
        </footer>
      </main>
    </div>
  );
}
