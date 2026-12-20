import { useState, type FormEvent } from 'react';
import { Check, Loader2, LogOut, Trash2, Volume2 } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useTheme } from '@/src/context/ThemeContext';
import { useToast } from '@/src/context/ToastContext';
import { useVoice } from '@/src/hooks/useVoice';
import { profileFormSchema } from '@/src/lib/validation';
import { cn } from '@/src/lib/utils';
import type { ThemeMode } from '@/src/types';

interface SettingsViewProps {
  conversationCount: number;
  onClearAllHistory: () => Promise<void>;
}

const MODELS = [
  { id: 'gemini-helium', label: 'gemini-helium', note: 'Default balanced reasoning & speed' },
  { id: 'gemini-hydrogen', label: 'gemini-hydrogen', note: 'High-capability reasoning & coding' },
  { id: 'gemini-3.5-pro', label: 'gemini-3.5-pro', note: 'Deep reasoning & complex problem solving' },
  { id: 'gemini-3.5-flash', label: 'gemini-3.5-flash', note: 'Fast, capable everyday responses' },
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite', note: 'Lightweight & ultra-fast' },
];

export function SettingsView({ conversationCount, onClearAllHistory }: SettingsViewProps) {
  const { user, profile, settings, updateUserProfile, updateUserSettings, logout, needsEmailVerification } = useAuth();
  const { theme } = useTheme();
  const { toast } = useToast();

  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [jobTitle, setJobTitle] = useState(profile?.jobTitle || '');
  const [organization, setOrganization] = useState(profile?.organization || '');
  const [systemPrompt, setSystemPrompt] = useState(settings.systemPrompt || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const voice = useVoice({
    voiceURI: settings.voiceURI,
    speechRate: settings.speechRate,
  });

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = profileFormSchema.safeParse({ displayName, jobTitle, organization });
    if (!parsed.success) {
      toast({
        title: 'Check profile fields',
        description: parsed.error.issues[0]?.message,
        variant: 'error',
      });
      return;
    }
    setSavingProfile(true);
    try {
      await updateUserProfile(parsed.data);
      toast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Unable to save profile.',
        variant: 'error',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSystemPrompt = async () => {
    setSavingPrompt(true);
    try {
      await updateUserSettings({ systemPrompt: systemPrompt.slice(0, 2000) });
      toast({ title: 'Assistant instructions saved', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Could not save instructions',
        description: err instanceof Error ? err.message : 'Database error.',
        variant: 'error',
      });
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleToggleSetting = async (
    key: 'notificationsEnabled' | 'sendWithEnter' | 'autoTitleConversations' | 'voiceAutoSpeak',
    value: boolean
  ) => {
    try {
      await updateUserSettings({ [key]: value });
    } catch (err) {
      toast({
        title: 'Preference update failed',
        description: err instanceof Error ? err.message : 'Database error.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#0B0F17] px-4 sm:px-8 py-8">
      <div className="mx-auto max-w-3xl space-y-8">
        <header className="border-b border-slate-200 dark:border-slate-800 pb-5">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage your profile, model preferences, voice controls, and chat history.
          </p>
        </header>

        {/* Profile Section */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Profile information
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {user?.email} · Role: {profile?.role === 'admin' ? 'Administrator' : 'Member'}
          </p>

          <form onSubmit={handleSaveProfile} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="set-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Display name
              </label>
              <input
                id="set-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E131E] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Job title
              </label>
              <input
                id="set-title"
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="QA Engineer"
                className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E131E] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-org" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Organization
              </label>
              <input
                id="set-org"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="PITECHPEDIA"
                className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E131E] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={savingProfile || needsEmailVerification}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Save profile
              </button>
            </div>
          </form>
        </section>

        {/* Appearance Section */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Appearance
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Choose how PITECH AI renders across your workspace.
          </p>
          <div className="mt-4 inline-flex rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1 gap-1">
            {(['light', 'dark', 'system'] as ThemeMode[]).map((modeOption) => (
              <button
                key={modeOption}
                type="button"
                onClick={() => void updateUserSettings({ theme: modeOption })}
                className={cn(
                  'rounded-md px-4 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer',
                  theme === modeOption
                    ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {modeOption}
              </button>
            ))}
          </div>
        </section>

        {/* Chat Preferences */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Chat preferences
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Configure your default model, keyboard submission, and custom instructions.
            </p>
          </div>

          <div>
            <label htmlFor="set-model" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Default Gemini model
            </label>
            <select
              id="set-model"
              value={settings.preferredModel}
              onChange={(e) => void updateUserSettings({ preferredModel: e.target.value })}
              className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E131E] px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            >
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.note}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            <ToggleRow
              label="Send messages with Enter"
              description="Press Shift + Enter to insert a new line."
              checked={settings.sendWithEnter}
              onChange={(v) => void handleToggleSetting('sendWithEnter', v)}
            />
            <ToggleRow
              label="Auto-generate conversation titles"
              description="Summarize the first prompt into a short sidebar title."
              checked={settings.autoTitleConversations}
              onChange={(v) => void handleToggleSetting('autoTitleConversations', v)}
            />
            <ToggleRow
              label="Notification toasts"
              description="Show status alerts for saves, uploads, and errors."
              checked={settings.notificationsEnabled}
              onChange={(v) => void handleToggleSetting('notificationsEnabled', v)}
            />
          </div>

          <div>
            <label htmlFor="set-system-prompt" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Custom assistant instructions
            </label>
            <textarea
              id="set-system-prompt"
              rows={3}
              maxLength={2000}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Optional tone, formatting, or domain preferences added to your chats…"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E131E] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {systemPrompt.length}/2000
              </span>
              <button
                type="button"
                disabled={savingPrompt || needsEmailVerification}
                onClick={() => void handleSaveSystemPrompt()}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {savingPrompt ? 'Saving…' : 'Save instructions'}
              </button>
            </div>
          </div>
        </section>

        {/* Voice Preferences */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Voice preferences
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Speech recognition: {voice.sttSupported ? 'Supported in this browser' : 'Not supported in this browser'} · Text-to-speech: {voice.ttsSupported ? 'Supported' : 'Not supported'}
            </p>
          </div>

          <ToggleRow
            label="Read new AI responses aloud"
            description="Automatically play speech synthesis after streaming finishes."
            checked={settings.voiceAutoSpeak}
            onChange={(v) => void handleToggleSetting('voiceAutoSpeak', v)}
          />

          {voice.ttsSupported && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2">
              <div>
                <label htmlFor="set-voice" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Speech voice
                </label>
                <select
                  id="set-voice"
                  value={settings.voiceURI}
                  onChange={(e) => void updateUserSettings({ voiceURI: e.target.value })}
                  className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E131E] px-3 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">System default voice</option>
                  {voice.voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="set-rate" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Speech rate
                  </label>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {Number(settings.speechRate || 1).toFixed(1)}x
                  </span>
                </div>
                <input
                  id="set-rate"
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={settings.speechRate}
                  onChange={(e) =>
                    void updateUserSettings({ speechRate: parseFloat(e.target.value) })
                  }
                  className="mt-2 w-full accent-blue-600"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={() =>
                    voice.speak('settings_preview', 'Hello, this is PITECH AI voice synthesis preview.')
                  }
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Test voice output
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Data & Account Actions */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Data and session
          </h2>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Clear all chat history
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Permanently delete your {conversationCount} saved conversation{conversationCount === 1 ? '' : 's'} and messages.
              </p>
            </div>
            {confirmClearAll ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={async () => {
                    setClearingAll(true);
                    try {
                      await onClearAllHistory();
                      toast({ title: 'All conversations deleted', variant: 'info' });
                      setConfirmClearAll(false);
                    } finally {
                      setClearingAll(false);
                    }
                  }}
                  className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  {clearingAll ? 'Clearing…' : 'Confirm delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={conversationCount === 0 || needsEmailVerification}
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-red-300 dark:border-red-900/70 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear history
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Sign out of PITECH AI
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                End your current authenticated session on this browser.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{label}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
          checked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
        )}
      >
        <span
          className={cn(
            'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5',
            checked ? 'translate-x-5.5' : 'translate-x-0.5'
          )}
        />
      </button>
    </div>
  );
}
