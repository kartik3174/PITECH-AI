import { useMemo, useState } from 'react';
import { Loader2, MailWarning, Menu, RefreshCw } from 'lucide-react';
import { AdminDashboard } from '@/src/components/admin/AdminDashboard';
import { AuthScreen } from '@/src/components/auth/AuthScreen';
import { ChatWorkspace } from '@/src/components/chat/ChatWorkspace';
import { Sidebar } from '@/src/components/layout/Sidebar';
import { SettingsView } from '@/src/components/settings/SettingsView';
import { ErrorBoundary } from '@/src/components/ui/ErrorBoundary';
import { Logo } from '@/src/components/ui/Logo';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { ThemeProvider } from '@/src/context/ThemeContext';
import { ToastProvider, useToast } from '@/src/context/ToastContext';
import { useConversations } from '@/src/hooks/useConversations';
import type { AppView } from '@/src/types';

function WorkspaceShell() {
  const {
    user,
    authReady,
    isAdmin,
    needsEmailVerification,
    recoveryMode,
    resendVerificationEmail,
    refreshAuthUser,
  } = useAuth();
  const { toast } = useToast();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('chat');
  const [checkingVerification, setCheckingVerification] = useState(false);

  const convState = useConversations();

  const activeConversation = useMemo(
    () => convState.conversations.find((c) => c.id === convState.activeConversationId) ?? null,
    [convState.conversations, convState.activeConversationId]
  );

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#0B0F17]">
        <div className="flex flex-col items-center gap-3">
          <Logo size="lg" />
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
            <span>Loading workspace…</span>
          </div>
        </div>
      </div>
    );
  }

  if (recoveryMode) {
    return <AuthScreen />;
  }

  if (!user) {
    return <AuthScreen />;
  }

  const effectiveView: AppView = activeView === 'admin' && !isAdmin ? 'chat' : activeView;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      <Sidebar
        open={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        activeView={effectiveView}
        onSelectView={setActiveView}
        conversations={convState.conversations}
        loadingConversations={convState.loadingConversations}
        activeConversationId={convState.activeConversationId}
        onNewChat={() => {
          convState.setActiveConversationId(null);
          convState.setMessages([]);
        }}
        onSelectConversation={(id) => convState.setActiveConversationId(id)}
        onRenameConversation={async (id, title) => {
          try {
            await convState.renameConversation(id, title);
            toast({ title: 'Conversation renamed', variant: 'success' });
          } catch (err) {
            toast({
              title: 'Rename failed',
              description: err instanceof Error ? err.message : 'Unable to rename.',
              variant: 'error',
            });
          }
        }}
        onDeleteConversation={async (id) => {
          try {
            await convState.deleteConversation(id);
            toast({ title: 'Conversation deleted', variant: 'info' });
          } catch (err) {
            toast({
              title: 'Delete failed',
              description: err instanceof Error ? err.message : 'Unable to delete.',
              variant: 'error',
            });
          }
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Header */}
        <header className="flex h-14 items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131E] px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Logo size="sm" />
          <div className="w-10" aria-hidden="true" />
        </header>

        {/* Email Verification Banner (required for verified Supabase operations) */}
        {needsEmailVerification && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-4 sm:px-6 py-2.5 text-xs text-amber-900 dark:text-amber-200"
          >
            <div className="flex items-center gap-2">
              <MailWarning className="h-4 w-4 shrink-0" />
              <span>
                Verify your email address (<strong>{user.email}</strong>) to save chats and upload documents.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await resendVerificationEmail();
                    toast({ title: 'Verification email sent', variant: 'success' });
                  } catch (err) {
                    toast({
                      title: 'Could not send email',
                      description: err instanceof Error ? err.message : 'Try again later.',
                      variant: 'error',
                    });
                  }
                }}
                className="rounded-md border border-amber-300 dark:border-amber-700 px-2.5 py-1 font-medium hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer whitespace-nowrap"
              >
                Resend link
              </button>
              <button
                type="button"
                disabled={checkingVerification}
                onClick={async () => {
                  setCheckingVerification(true);
                  try {
                    await refreshAuthUser();
                  } finally {
                    setCheckingVerification(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-2.5 py-1 font-medium text-white hover:bg-amber-800 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`h-3 w-3 ${checkingVerification ? 'animate-spin' : ''}`} />
                I&apos;ve verified
              </button>
            </div>
          </div>
        )}

        {effectiveView === 'settings' ? (
          <SettingsView
            conversationCount={convState.conversations.length}
            onClearAllHistory={convState.clearAllConversations}
          />
        ) : effectiveView === 'admin' ? (
          <AdminDashboard />
        ) : (
          <ChatWorkspace
            activeConversation={activeConversation}
            messages={convState.messages}
            setMessages={convState.setMessages}
            loadingMessages={convState.loadingMessages}
            onCreateConversation={convState.createConversation}
            onTouchConversation={convState.touchConversation}
            onSaveMessage={convState.saveMessage}
            onClearConversation={convState.clearConversationMessages}
            onSaveFileRecord={convState.saveFileRecord}
            onLogUsage={convState.logUsage}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <WorkspaceShell />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
