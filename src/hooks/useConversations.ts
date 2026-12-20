import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '@/src/context/AuthContext';
import { db } from '@/src/lib/firebase';
import { handleFirestoreError, OperationType } from '@/src/lib/firestoreError';
import { generateSafeId, truncateText } from '@/src/lib/utils';
import type {
  AttachmentMeta,
  ChatMessage,
  Conversation,
  UploadedDocument,
} from '@/src/types';

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function useConversations() {
  const { user, authReady } = useAuth();
  const uid = user?.uid;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const skipNextLoadRef = useRef<string | null>(null);

  // Subscribe to owner-scoped conversations (sorted client-side to avoid composite index requirements)
  useEffect(() => {
    if (!authReady || !uid) {
      setConversations([]);
      setActiveConversationId(null);
      setMessages([]);
      setLoadingConversations(false);
      return;
    }

    setLoadingConversations(true);
    const path = 'conversations';
    const q = query(
      collection(db, path),
      where('uid', '==', uid),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Conversation[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Conversation, 'id'>),
        }));
        list.sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
        setConversations(list);
        setLoadingConversations(false);
      },
      (error) => {
        setLoadingConversations(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [authReady, uid]);

  // Load messages for active conversation
  const loadMessages = useCallback(
    async (conversationId: string) => {
      if (!uid) return;
      setLoadingMessages(true);
      const path = `conversations/${conversationId}/messages`;
      try {
        const q = query(
          collection(db, 'conversations', conversationId, 'messages'),
          where('uid', '==', uid),
          limit(200)
        );
        const snap = await getDocs(q);
        const items: ChatMessage[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }));
        items.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
        setMessages(items);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      } finally {
        setLoadingMessages(false);
      }
    },
    [uid]
  );

  useEffect(() => {
    if (!activeConversationId || !uid) {
      setMessages([]);
      return;
    }
    if (skipNextLoadRef.current === activeConversationId) {
      skipNextLoadRef.current = null;
      return;
    }
    void loadMessages(activeConversationId);
  }, [activeConversationId, uid, loadMessages]);

  const createConversation = useCallback(
    async (title: string, model: string): Promise<Conversation> => {
      if (!user) throw new Error('Please sign in first.');
      if (!user.emailVerified) {
        throw new Error('Verify your email address before saving conversations.');
      }

      const id = generateSafeId('conv');
      const safeTitle = (title.trim() || 'New conversation').slice(0, 160);
      const safeModel = model.slice(0, 64);
      const path = `conversations/${id}`;

      try {
        await setDoc(doc(db, 'conversations', id), {
          uid: user.uid,
          title: safeTitle,
          model: safeModel,
          messageCount: 0,
          lastMessagePreview: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }

      const created: Conversation = {
        id,
        uid: user.uid,
        title: safeTitle,
        model: safeModel,
        messageCount: 0,
        lastMessagePreview: '',
      };
      skipNextLoadRef.current = id;
      setActiveConversationId(id);
      return created;
    },
    [user]
  );

  const renameConversation = useCallback(
    async (conversationId: string, newTitle: string) => {
      if (!user) throw new Error('Please sign in first.');
      if (!user.emailVerified) {
        throw new Error('Verify your email address before renaming conversations.');
      }
      const safeTitle = newTitle.trim().slice(0, 160);
      if (!safeTitle) throw new Error('Title cannot be empty.');
      const path = `conversations/${conversationId}`;
      try {
        await updateDoc(doc(db, 'conversations', conversationId), {
          title: safeTitle,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const touchConversation = useCallback(
    async (
      conversationId: string,
      updates: {
        messageCount: number;
        lastMessagePreview: string;
        model?: string;
        title?: string;
      }
    ) => {
      if (!user || !user.emailVerified) return;
      const path = `conversations/${conversationId}`;
      const payload: Record<string, unknown> = {
        messageCount: Math.max(0, Math.min(10000, updates.messageCount)),
        lastMessagePreview: truncateText(updates.lastMessagePreview, 240),
        updatedAt: serverTimestamp(),
      };
      if (updates.model) payload.model = updates.model.slice(0, 64);
      if (updates.title) payload.title = updates.title.trim().slice(0, 160);

      try {
        await updateDoc(doc(db, 'conversations', conversationId), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const saveMessage = useCallback(
    async (params: {
      conversationId: string;
      role: 'user' | 'assistant';
      content: string;
      model?: string;
      attachments?: AttachmentMeta[];
    }): Promise<string> => {
      if (!user) throw new Error('Please sign in first.');
      if (!user.emailVerified) {
        throw new Error('Verify your email address to persist messages.');
      }
      const messageId = generateSafeId('msg');
      const path = `conversations/${params.conversationId}/messages/${messageId}`;
      const safeContent = params.content.slice(0, 100000);

      const payload: Record<string, unknown> = {
        uid: user.uid,
        conversationId: params.conversationId,
        role: params.role,
        content: safeContent,
        createdAt: serverTimestamp(),
      };
      if (params.model) payload.model = params.model.slice(0, 64);
      if (params.attachments && params.attachments.length > 0) {
        payload.attachments = params.attachments.slice(0, 5).map((a) => ({
          fileId: a.fileId.slice(0, 128),
          fileName: a.fileName.slice(0, 255),
          fileType: a.fileType,
          ...(typeof a.sizeBytes === 'number' ? { sizeBytes: a.sizeBytes } : {}),
        }));
      }

      try {
        await setDoc(
          doc(db, 'conversations', params.conversationId, 'messages', messageId),
          payload
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }

      return messageId;
    },
    [user]
  );

  const clearConversationMessages = useCallback(
    async (conversationId: string) => {
      if (!user || !user.emailVerified) return;
      const path = `conversations/${conversationId}/messages`;
      try {
        const q = query(
          collection(db, 'conversations', conversationId, 'messages'),
          where('uid', '==', user.uid),
          limit(200)
        );
        const snap = await getDocs(q);
        const batch = writeBatch(db);
        for (const msgDoc of snap.docs) {
          batch.delete(msgDoc.ref);
        }
        batch.update(doc(db, 'conversations', conversationId), {
          messageCount: 0,
          lastMessagePreview: '',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        if (activeConversationId === conversationId) {
          setMessages([]);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [activeConversationId, user]
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      if (!user || !user.emailVerified) return;
      const path = `conversations/${conversationId}`;
      try {
        // Delete child messages first so parent Master Gate stays intact during deletes
        const q = query(
          collection(db, 'conversations', conversationId, 'messages'),
          where('uid', '==', user.uid),
          limit(200)
        );
        const snap = await getDocs(q);
        if (snap.docs.length > 0) {
          const batch = writeBatch(db);
          for (const msgDoc of snap.docs) {
            batch.delete(msgDoc.ref);
          }
          await batch.commit();
        }
        await deleteDoc(doc(db, 'conversations', conversationId));
        if (activeConversationId === conversationId) {
          setActiveConversationId(null);
          setMessages([]);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [activeConversationId, user]
  );

  const clearAllConversations = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    for (const conv of conversations) {
      await deleteConversation(conv.id);
    }
  }, [conversations, deleteConversation, user]);

  const saveFileRecord = useCallback(
    async (uploaded: UploadedDocument, conversationId?: string) => {
      if (!user || !user.emailVerified) return;
      const path = `files/${uploaded.fileId}`;
      const payload: Record<string, unknown> = {
        uid: user.uid,
        fileName: uploaded.fileName.slice(0, 255),
        fileType: uploaded.fileType,
        mimeType: uploaded.mimeType.slice(0, 120),
        sizeBytes: Math.min(10485760, Math.max(1, uploaded.sizeBytes ?? 1)),
        storagePath: uploaded.storagePath.slice(0, 512),
        extractedText: (uploaded.extractedText ?? '').slice(0, 55000),
        uploadedAt: serverTimestamp(),
      };
      if (conversationId) {
        payload.conversationId = conversationId.slice(0, 128);
      }
      try {
        await setDoc(doc(db, 'files', uploaded.fileId), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const logUsage = useCallback(
    async (entry: {
      model: string;
      tokenCount: number;
      promptTokens?: number;
      completionTokens?: number;
      latencyMs?: number;
      status: 'success' | 'error';
      errorCode?: string;
    }) => {
      if (!user || !user.emailVerified) return;
      const id = generateSafeId('use');
      const path = `usage/${id}`;
      const payload: Record<string, unknown> = {
        uid: user.uid,
        model: entry.model.slice(0, 64),
        tokenCount: Math.max(0, Math.min(10000000, Math.round(entry.tokenCount))),
        status: entry.status,
        timestamp: serverTimestamp(),
      };
      if (typeof entry.promptTokens === 'number') {
        payload.promptTokens = Math.max(0, Math.round(entry.promptTokens));
      }
      if (typeof entry.completionTokens === 'number') {
        payload.completionTokens = Math.max(0, Math.round(entry.completionTokens));
      }
      if (typeof entry.latencyMs === 'number') {
        payload.latencyMs = Math.max(0, Math.min(300000, Math.round(entry.latencyMs)));
      }
      if (entry.errorCode) {
        payload.errorCode = entry.errorCode.slice(0, 80);
      }
      try {
        await setDoc(doc(db, 'usage', id), payload);
      } catch {
        // Non-fatal telemetry write failure should not interrupt the user's chat response
      }
    },
    [user]
  );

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
