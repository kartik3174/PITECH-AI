import { useMemo, useState } from 'react';
import {
  Check,
  LogOut,
  MessageSquare,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  Shield,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { Logo } from '@/src/components/ui/Logo';
import { useAuth } from '@/src/context/AuthContext';
import { useTheme } from '@/src/context/ThemeContext';
import { cn, formatTimestamp, isValidSafeUrl } from '@/src/lib/utils';
import type { AppView, Conversation } from '@/src/types';

interface SidebarProps {
  open: boolean;
  onCloseMobile: () => void;
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  conversations: Conversation[];
  loadingConversations: boolean;
  activeConversationId: string | null;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
}

export function Sidebar({
  open,
  onCloseMobile,
  activeView,
  onSelectView,
  conversations,
  loadingConversations,
  activeConversationId,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
}: SidebarProps) {
  const { user, profile, isAdmin, logout } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [conversations, searchQuery]);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
    setDeletingId(null);
  };

  const commitRename = async (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      await onRenameConversation(id, trimmed);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const displayName = profile?.displayName || String(user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'User');
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const avatarUrl = isValidSafeUrl(profile?.photoURL || String(user?.user_metadata?.avatar_url || '') || undefined)
    ? (profile?.photoURL || String(user?.user_metadata?.avatar_url || '') || undefined)
    : undefined;

  return (
    <>
      {/* Mobile Backdrop */}
      {open && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={onCloseMobile}
          className="fixed inset-0 z-30 bg-slate-950/45 lg:hidden cursor-pointer"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-[272px] shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131E] transition-transform duration-200 ease-out lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
        aria-label="Workspace navigation"
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4">
          <button
            type="button"
            onClick={() => {
              onSelectView('chat');
              onCloseMobile();
            }}
            className="focus-visible:outline-2 focus-visible:outline-blue-600 rounded-md cursor-pointer"
          >
            <Logo size="md" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* New Chat + Search */}
        <div className="p-3 space-y-2.5">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onSelectView('chat');
              onCloseMobile();
            }}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Chat
          </button>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations"
              aria-label="Search conversations"
              className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B29] pl-8 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto px-3 pb-3">
          <div className="px-2 pb-1.5 pt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Recent conversations
          </div>

          {loadingConversations ? (
            <div className="space-y-2 px-2 py-2" aria-busy="true" aria-label="Loading conversations">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-9 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-2 py-8 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {searchQuery.trim()
                  ? 'No matching conversations found.'
                  : 'Your saved chats will appear here.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-0.5">
              {filtered.map((conv) => {
                const isActive = activeView === 'chat' && conv.id === activeConversationId;
                const isEditing = editingId === conv.id;
                const isDeleting = deletingId === conv.id;

                return (
                  <li key={conv.id} className="group relative">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void commitRename(conv.id);
                        }}
                        className="flex items-center gap-1 rounded-lg border border-blue-500 bg-white dark:bg-[#141B29] px-2 py-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setEditingId(null);
                              setEditingTitle('');
                            }
                          }}
                          className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                          aria-label="Rename conversation"
                        />
                        <button
                          type="submit"
                          aria-label="Save conversation title"
                          className="rounded p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : isDeleting ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-2.5 py-2 text-xs">
                        <span className="truncate text-red-700 dark:text-red-300 font-medium">
                          Delete chat?
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              setDeletingId(null);
                              await onDeleteConversation(conv.id);
                            }}
                            className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-red-700 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingId(null)}
                            className="rounded px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={cn(
                          'flex items-center gap-2 rounded-lg px-2.5 py-2 transition-colors',
                          isActive
                            ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/45'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectConversation(conv.id);
                            onSelectView('chat');
                            onCloseMobile();
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                        >
                          <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium leading-tight">
                              {conv.title}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400 tabular-nums">
                              {formatTimestamp(conv.updatedAt)} · {conv.messageCount || 0} msgs
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => startRename(conv)}
                            aria-label={`Rename ${conv.title}`}
                            className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingId(conv.id);
                              setEditingId(null);
                            }}
                            aria-label={`Delete ${conv.title}`}
                            className="rounded p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Workspace Navigation Links */}
        <div className="border-t border-slate-200 dark:border-slate-800 p-2 space-y-0.5">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onSelectView('admin');
                onCloseMobile();
              }}
              className={cn(
                'flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer',
                activeView === 'admin'
                  ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/45 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">Admin Dashboard</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onSelectView('settings');
              onCloseMobile();
            }}
            className={cn(
              'flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer',
              activeView === 'settings'
                ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/45 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Settings</span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/45 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4 shrink-0" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" />
            )}
            <span className="whitespace-nowrap">
              {resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
            </span>
          </button>
        </div>

        {/* User Profile Footer */}
        <div className="border-t border-slate-200 dark:border-slate-800 p-3">
          <div className="flex items-center gap-2.5">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 dark:bg-blue-600 text-xs font-semibold text-white">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {displayName}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {isAdmin ? 'Administrator' : 'Member'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
