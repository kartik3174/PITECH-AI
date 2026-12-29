import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/src/context/AuthContext';
import { getSupabaseClient } from '@/src/lib/supabase';
import { generateSafeId, truncateText } from '@/src/lib/utils';
import type {
  AttachmentMeta,
  ChatMessage,
  Conversation,
  UploadedDocument,
} from '@/src/types';

type ConversationRow = {
  id: string;
  uid: string;
  title: string;
  model: string;
  message_count: number;
  last_message_preview: string;
  created_at: string;
  updated_at: string;
};

type MessageRow = {
  id: string;
  uid: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string | null;
  attachments?: AttachmentMeta[] | null;
  created_at: string;
};

function mapConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    uid: row.uid,
    title: row.title,
    model: row.model,
    messageCount: row.message_count,
    lastMessagePreview: row.last_message_preview,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    uid: row.uid,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    model: row.model ?? undefined,
    attachments: row.attachments ?? undefined,
    createdAt: row.created_at,
  };
}

function throwDbError(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export function useConversations() {
  const { user, authReady } = useAuth();
  const uid = user?.id;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const loadConversations = useCallback(async () => {
    if (!uid) {
      setConversations([]);
      setLoadingConversations(false);
      return;
    }

    setLoadingConversations(true);
    const { data, error } = await getSupabaseClient()
      .from('conversations')
      .select('*')
      .eq('uid', uid)
      .order('updated_at', { ascending: false })
      .limit(100);

    if (error) {
      setLoadingConversations(false);
      throw new Error(error.message);
    }
    setConversations((data ?? []).map((row) => mapConversation(row as ConversationRow)));
    setLoadingConversations(false);
  }, [uid]);

  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      setConversations([]);
      setActiveConversationId(null);
      setMessages([]);
      setLoadingConversations(false);
      return;
    }

    void loadConversations().catch((error: unknown) => {
      console.error('Failed to load conversations:', error);
    });

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel('conversations:' + uid)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations', filter: 'uid=eq.' + uid },
        () => { void loadConversations().catch((error: unknown) => console.error(error)); }
      )
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [authReady, uid, loadConversations]);

  const loadMessages = useCallback(async (conversationId: string) => {
    if (!uid) return;
    setLoadingMessages(true);
    const { data, error } = await getSupabaseClient()
      .from('messages')
      .select('*')
      .eq('uid', uid)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(200);

    if (error) {
      setLoadingMessages(false);
      throw new Error(error.message);
    }
    setMessages((data ?? []).map((row) => mapMessage(row as MessageRow)));
    setLoadingMessages(false);
  }, [uid]);

  useEffect(() => {
    if (!activeConversationId || !uid) {
      setMessages([]);
      return;
    }

    void loadMessages(activeConversationId).catch((error: unknown) => {
      console.error('Failed to load conversation messages:', error);
    });

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel('messages:' + activeConversationId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: 'conversation_id=eq.' + activeConversationId,
        },
        () => { void loadMessages(activeConversationId).catch((error: unknown) => console.error(error)); }
      )
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [activeConversationId, uid, loadMessages]);

  const createConversation = useCallback(async (
    title: string,
    model: string
  ): Promise<Conversation> => {
    if (!user) throw new Error('Please sign in first.');

    const id = generateSafeId('conv');
    const { data, error } = await getSupabaseClient()
      .from('conversations')
      .insert({
        id,
        uid: user.id,
        title: (title.trim() || 'New conversation').slice(0, 160),
        model: model.slice(0, 64),
        message_count: 0,
        last_message_preview: '',
      })
      .select('*')
      .single();

    throwDbError(error);
    if (!data) throw new Error('The conversation could not be created.');

    const created = mapConversation(data as ConversationRow);
    setActiveConversationId(id);
    setMessages([]);
    return created;
  }, [user]);

  const renameConversation = useCallback(async (conversationId: string, newTitle: string) => {
    if (!user) throw new Error('Please sign in first.');
    const safeTitle = newTitle.trim().slice(0, 160);
    if (!safeTitle) throw new Error('Title cannot be empty.');

    const { error } = await getSupabaseClient()
      .from('conversations')
      .update({ title: safeTitle, updated_at: new Date().toISOString() })
      .eq('id', conversationId)
      .eq('uid', user.id);
    throwDbError(error);
    await loadConversations();
  }, [loadConversations, user]);

  const touchConversation = useCallback(async (
    conversationId: string,
    updates: {
      messageCount: number;
      lastMessagePreview: string;
      model?: string;
      title?: string;
    }
  ) => {
    if (!user) return;

    const payload: Record<string, unknown> = {
      message_count: Math.max(0, Math.min(10000, updates.messageCount)),
      last_message_preview: truncateText(updates.lastMessagePreview, 240),
      updated_at: new Date().toISOString(),
    };
    if (updates.model) payload.model = updates.model.slice(0, 64);
    if (updates.title) payload.title = updates.title.trim().slice(0, 160);

    const { error } = await getSupabaseClient()
      .from('conversations')
      .update(payload)
      .eq('id', conversationId)
      .eq('uid', user.id);
    throwDbError(error);
  }, [user]);

  const saveMessage = useCallback(async (params: {
    conversationId: string;
    role: 'user' | 'assistant';
    content: string;
    model?: string;
    attachments?: AttachmentMeta[];
  }): Promise<string> => {
    if (!user) throw new Error('Please sign in first.');

    const messageId = generateSafeId('msg');
    const payload: Record<string, unknown> = {
      id: messageId,
      uid: user.id,
      conversation_id: params.conversationId,
      role: params.role,
      content: params.content.slice(0, 100000),
    };
    if (params.model) payload.model = params.model.slice(0, 64);
    if (params.attachments?.length) {
      payload.attachments = params.attachments.slice(0, 5).map((item) => ({
        fileId: item.fileId.slice(0, 128),
        fileName: item.fileName.slice(0, 255),
        fileType: item.fileType,
        ...(typeof item.sizeBytes === 'number' ? { sizeBytes: item.sizeBytes } : {}),
      }));
    }

    const { error } = await getSupabaseClient().from('messages').insert(payload);
    throwDbError(error);
    return messageId;
  }, [user]);

  const clearConversationMessages = useCallback(async (conversationId: string) => {
    if (!user) return;

    const supabase = getSupabaseClient();
    const { error: deleteError } = await supabase
      .from('messages')
      .delete()
      .eq('conversation_id', conversationId)
      .eq('uid', user.id);
    throwDbError(deleteError);

    const { error: updateError } = await supabase
      .from('conversations')
      .update({
        message_count: 0,
        last_message_preview: '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversationId)
      .eq('uid', user.id);
    throwDbError(updateError);

    if (activeConversationId === conversationId) setMessages([]);
  }, [activeConversationId, user]);

  const deleteConversation = useCallback(async (conversationId: string) => {
    if (!user) return;
    const { error } = await getSupabaseClient()
      .from('conversations')
      .delete()
      .eq('id', conversationId)
      .eq('uid', user.id);
    throwDbError(error);

    if (activeConversationId === conversationId) {
      setActiveConversationId(null);
      setMessages([]);
    }
    await loadConversations();
  }, [activeConversationId, loadConversations, user]);

  const clearAllConversations = useCallback(async () => {
    if (!user) return;
    const { error } = await getSupabaseClient()
      .from('conversations')
      .delete()
      .eq('uid', user.id);
    throwDbError(error);
    setActiveConversationId(null);
    setMessages([]);
    await loadConversations();
  }, [loadConversations, user]);

  const saveFileRecord = useCallback(async (
    uploaded: UploadedDocument,
    conversationId?: string
  ) => {
    if (!user) return;
    const { error } = await getSupabaseClient().from('files').upsert({
      id: uploaded.fileId,
      uid: user.id,
      conversation_id: conversationId ?? null,
      file_name: uploaded.fileName.slice(0, 255),
      file_type: uploaded.fileType,
      mime_type: uploaded.mimeType.slice(0, 120),
      size_bytes: Math.min(10485760, Math.max(1, uploaded.sizeBytes ?? 1)),
      storage_path: uploaded.storagePath.slice(0, 512),
      extracted_text: (uploaded.extractedText ?? '').slice(0, 55000),
    });
    throwDbError(error);
  }, [user]);

  const logUsage = useCallback(async (_entry: {
    model: string;
    tokenCount: number;
    promptTokens?: number;
    completionTokens?: number;
    latencyMs?: number;
    status: 'success' | 'error';
    errorCode?: string;
  }) => {
    // Usage is logged by the Express server after each completed Groq request.
    // This avoids writing duplicate usage rows from the browser.
  }, []);

  return {
    conversations,
    loadingConversations,
    activeConversationId,
    setActiveConversationId,
    messages,
    setMessages,
    loadingMessages,
    createConversation,
    renameConversation,
    touchConversation,
    saveMessage,
    clearConversationMessages,
    deleteConversation,
    clearAllConversations,
    saveFileRecord,
    logUsage,
  };
}
