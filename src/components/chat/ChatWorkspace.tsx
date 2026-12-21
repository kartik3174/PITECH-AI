import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Pause,
  Play,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { MarkdownRenderer } from '@/src/components/chat/MarkdownRenderer';
import { useAuth } from '@/src/context/AuthContext';
import { useToast } from '@/src/context/ToastContext';
import { useVoice } from '@/src/hooks/useVoice';
import {
  generateConversationTitle,
  streamChatCompletion,
  uploadAndParseDocument,
} from '@/src/lib/api';
import { cn, deriveFallbackTitle, formatBytes, formatTimestamp, generateSafeId } from '@/src/lib/utils';
import { validateUploadFile } from '@/src/lib/validation';
import type {
  ChatMessage,
  ChatMode,
  Conversation,
  UploadedDocument,
} from '@/src/types';

interface ChatWorkspaceProps {
  activeConversation: Conversation | null;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  loadingMessages: boolean;
  onCreateConversation: (title: string, model: string) => Promise<Conversation>;
  onTouchConversation: (
    conversationId: string,
    updates: {
      messageCount: number;
      lastMessagePreview: string;
      model?: string;
      title?: string;
    }
  ) => Promise<void>;
  onSaveMessage: (params: {
    conversationId: string;
    role: 'user' | 'assistant';
    content: string;
    model?: string;
    attachments?: Array<{
      fileId: string;
      fileName: string;
      fileType: 'pdf' | 'txt' | 'docx';
      sizeBytes?: number;
    }>;
  }) => Promise<string>;
  onClearConversation: (conversationId: string) => Promise<void>;
  onSaveFileRecord: (doc: UploadedDocument, conversationId?: string) => Promise<void>;
  onLogUsage: (entry: {
    model: string;
    tokenCount: number;
    promptTokens?: number;
    completionTokens?: number;
    latencyMs?: number;
    status: 'success' | 'error';
    errorCode?: string;
  }) => Promise<void>;
}

const SUGGESTED_PROMPTS = [
  {
    title: 'Design a QA test plan',
    prompt:
      'Create a structured QA test plan covering unit, integration, API, security, and end-to-end test cases for a user authentication module.',
  },
  {
    title: 'Review TypeScript code',
    prompt:
      'Explain best practices for validating Express API request payloads with Zod and safely mapping validation errors to HTTP status codes in TypeScript.',
  },
  {
    title: 'Summarize technical docs',
    prompt:
      'What are the key elements I should include when writing an executive summary and risk matrix for a software release report?',
  },
  {
    title: 'Security checklist',
    prompt:
      'Provide a concise security audit checklist for a full-stack web app using Firebase Authentication, Cloud Firestore rules, and file uploads.',
  },
];

export function ChatWorkspace({
  activeConversation,
  messages,
  setMessages,
  loadingMessages,
  onCreateConversation,
  onTouchConversation,
  onSaveMessage,
  onClearConversation,
  onSaveFileRecord,
  onLogUsage,
}: ChatWorkspaceProps) {
  const { user, settings, needsEmailVerification } = useAuth();
  const { toast } = useToast();

  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<UploadedDocument[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const GROK_MODELS = ['grok-4.7', 'grok-3', 'grok-3-fast', 'grok-3-mini', 'grok-2-1212'];
  const resolveModel = (m?: string) => (m && GROK_MODELS.includes(m) ? m : 'grok-4.7');

  const [selectedModel, setSelectedModel] = useState<string>(
    resolveModel(activeConversation?.model || settings.preferredModel)
  );

  useEffect(() => {
    setSelectedModel(resolveModel(activeConversation?.model || settings.preferredModel));
  }, [activeConversation?.id, activeConversation?.model, settings.preferredModel]);

  const activeModel = selectedModel;

  const voice = useVoice({
    voiceURI: settings.voiceURI,
    speechRate: settings.speechRate,
    onTranscript: (chunk) => {
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
    },
  });

  useEffect(() => {
    if (voice.speechError) {
      toast({ title: 'Voice assistant', description: voice.speechError, variant: 'error' });
      voice.clearSpeechError();
    }
  }, [voice, toast]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
  }, [messages, isStreaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(180, Math.max(44, el.scrollHeight))}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationError = validateUploadFile(file);
    if (validationError) {
      toast({ title: 'Invalid file', description: validationError, variant: 'error' });
      return;
    }

    if (attachments.length >= 8) {
      toast({
        title: 'Attachment limit reached',
        description: 'You can attach up to 8 documents per message.',
        variant: 'error',
      });
      return;
    }

    setUploadingFile(true);
    try {
      const parsed = await uploadAndParseDocument(file);
      setAttachments((prev) => [...prev, parsed]);
      toast({
        title: 'Document ready',
        description: `${parsed.fileName} (${parsed.characterCount.toLocaleString()} characters extracted)${parsed.truncated ? ' — truncated to fit context limit' : ''}`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Upload failed',
        description: err instanceof Error ? err.message : 'Unable to parse document.',
        variant: 'error',
      });
    } finally {
      setUploadingFile(false);
    }
  };

  const removeAttachment = (fileId: string) => {
    setAttachments((prev) => prev.filter((item) => item.fileId !== fileId));
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  };

  const sendMessage = async (
    overridePrompt?: string,
    mode: ChatMode = 'chat',
    regenerateFromIndex?: number
  ) => {
    if (!user || isStreaming) return;
    if (needsEmailVerification) {
      toast({
        title: 'Email verification required',
        description: 'Verify your email address first so conversations and messages can be saved securely.',
        variant: 'error',
      });
      return;
    }

    const promptText = (overridePrompt ?? input).trim();
    if (!promptText) return;

    const docsToSend = regenerateFromIndex !== undefined ? [] : [...attachments];
    if (regenerateFromIndex === undefined) {
      setInput('');
      setAttachments([]);
    }

    if (voice.isListening) {
      voice.stopListening();
    }

    let conversation = activeConversation;
    const isBrandNew = !conversation;

    try {
      if (!conversation) {
        const initialTitle = deriveFallbackTitle(promptText);
        conversation = await onCreateConversation(initialTitle, activeModel);
      }
    } catch (err) {
      toast({
        title: 'Could not start conversation',
        description: err instanceof Error ? err.message : 'Database error.',
        variant: 'error',
      });
      return;
    }

    const conversationId = conversation.id;
    const priorHistory =
      regenerateFromIndex !== undefined
        ? messages
          .slice(0, regenerateFromIndex)
          .filter((m) => !m.error && m.content.trim().length > 0)
          .map((m) => ({ role: m.role, content: m.content }))
        : messages
          .filter((m) => !m.error && m.content.trim().length > 0)
          .map((m) => ({ role: m.role, content: m.content }));

    const attachMeta = docsToSend.map((d) => ({
      fileId: d.fileId,
      fileName: d.fileName,
      fileType: d.fileType,
      sizeBytes: d.sizeBytes,
    }));

    const tempUserId = generateSafeId('tmpu');
    const tempAssistantId = generateSafeId('tmpa');

    if (regenerateFromIndex === undefined) {
      const userMsg: ChatMessage = {
        id: tempUserId,
        uid: user.uid,
        conversationId,
        role: 'user',
        content: promptText,
        attachments: attachMeta,
      };
      const assistantPlaceholder: ChatMessage = {
        id: tempAssistantId,
        uid: user.uid,
        conversationId,
        role: 'assistant',
        content: '',
        model: activeModel,
        pending: true,
      };
      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);

      // Persist user message + uploaded file metadata
      try {
        const persistedUserId = await onSaveMessage({
          conversationId,
          role: 'user',
          content: promptText,
          attachments: attachMeta,
        });
        setMessages((prev) =>
          prev.map((m) => (m.id === tempUserId ? { ...m, id: persistedUserId } : m))
        );
        for (const docItem of docsToSend) {
          void onSaveFileRecord(docItem, conversationId);
        }
      } catch (err) {
        toast({
          title: 'Message save failed',
          description: err instanceof Error ? err.message : 'Unable to save prompt.',
          variant: 'error',
        });
      }
    } else {
      setMessages((prev) => [
        ...prev.slice(0, regenerateFromIndex),
        {
          id: tempAssistantId,
          uid: user.uid,
          conversationId,
          role: 'assistant',
          content: '',
          model: activeModel,
          pending: true,
        },
      ]);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    let accumulated = '';
    try {
      const done = await streamChatCompletion({
        conversationId,
        message: promptText,
        history: priorHistory,
        documents: docsToSend,
        model: activeModel,
        systemPrompt: settings.systemPrompt,
        mode,
        signal: controller.signal,
        onDelta: (chunk) => {
          accumulated += chunk;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? { ...m, content: accumulated, pending: true } : m
            )
          );
        },
      });

      const finalText = accumulated.trim();
      if (!finalText) {
        throw new Error('The AI service returned an empty response. Please try again.');
      }

      const persistedAssistantId = await onSaveMessage({
        conversationId,
        role: 'assistant',
        content: finalText,
        model: done.model,
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempAssistantId
            ? { ...m, id: persistedAssistantId, content: finalText, model: done.model, pending: false }
            : m
        )
      );

      let nextTitle: string | undefined;
      if (isBrandNew && settings.autoTitleConversations) {
        const aiTitle = await generateConversationTitle(promptText, done.model);
        if (aiTitle) nextTitle = aiTitle;
      }

      const totalMessages =
        regenerateFromIndex !== undefined
          ? regenerateFromIndex + 1
          : messages.length + 2;

      await onTouchConversation(conversationId, {
        messageCount: totalMessages,
        lastMessagePreview: finalText,
        model: done.model,
        ...(nextTitle ? { title: nextTitle } : {}),
      });

      void onLogUsage({
        model: done.model,
        tokenCount: done.tokenCount,
        promptTokens: done.promptTokens,
        completionTokens: done.completionTokens,
        latencyMs: done.latencyMs,
        status: 'success',
      });

      if (settings.voiceAutoSpeak && voice.ttsSupported) {
        voice.speak(persistedAssistantId, finalText);
      }
    } catch (err) {
      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        controller.signal.aborted;

      if (isAbort) {
        if (accumulated.trim()) {
          const partial = `${accumulated.trim()}\n\n*(Generation stopped)*`;
          const persistedId = await onSaveMessage({
            conversationId,
            role: 'assistant',
            content: partial,
            model: activeModel,
          }).catch(() => tempAssistantId);

          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? { ...m, id: persistedId, content: partial, pending: false }
                : m
            )
          );
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
        }
        toast({ title: 'Generation stopped', variant: 'info' });
      } else {
        const errMessage = err instanceof Error ? err.message : 'Unable to generate response.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId
              ? { ...m, content: '', error: errMessage, pending: false }
              : m
          )
        );
        void onLogUsage({
          model: activeModel,
          tokenCount: 0,
          status: 'error',
          errorCode: 'STREAM_FAILED',
        });
        toast({ title: 'Response error', description: errMessage, variant: 'error' });
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleRegenerate = (assistantIndex: number) => {
    const prevUser = [...messages.slice(0, assistantIndex)]
      .reverse()
      .find((m) => m.role === 'user');
    if (!prevUser) return;
    void sendMessage(prevUser.content, 'chat', assistantIndex);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast({ title: 'Copy failed', description: 'Clipboard permission denied.', variant: 'error' });
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && settings.sendWithEnter) {
      e.preventDefault();
      if (!isStreaming && input.trim()) {
        void sendMessage();
      }
    }
  };

  const showWelcome = !loadingMessages && messages.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-50 dark:bg-[#0B0F17]">
      {/* Optional Conversation Sub-Toolbar */}
      {activeConversation && messages.length > 0 && (
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/90 bg-white/80 dark:bg-[#0E131E]/80 px-4 sm:px-6 py-2.5 text-xs">
          <div className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-200">
            {activeConversation.title}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <select
              aria-label="Select AI model"
              value={activeModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              disabled={isStreaming}
              className="rounded-md border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-700 dark:text-slate-300 focus:border-blue-500 focus:outline-none cursor-pointer disabled:opacity-50"
            >
              <option value="grok-4.7">grok-4.7</option>
              <option value="grok-3">grok-3</option>
              <option value="grok-3-fast">grok-3-fast</option>
              <option value="grok-3-mini">grok-3-mini</option>
              <option value="grok-2-1212">grok-2-1212</option>
            </select>
            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                  Clear messages?
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    setConfirmClear(false);
                    await onClearConversation(activeConversation.id);
                    toast({ title: 'Conversation cleared', variant: 'info' });
                  }}
                  className="rounded bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-700 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* Messages Viewport */}
      <div className="flex-1 overflow-y-auto">
        {loadingMessages ? (
          <div className="mx-auto max-w-3xl space-y-5 px-4 sm:px-6 py-10" aria-busy="true">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-2 animate-pulse">
                <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-16 w-full rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
              </div>
            ))}
          </div>
        ) : showWelcome ? (
          <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center px-4 sm:px-6 py-12 text-center">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white text-balance">
              How can I help you work today?
            </h1>
            <p className="mt-3 max-w-xl text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Ask engineering or QA questions, attach PDF, DOCX, or TXT files for instant analysis, or dictate prompts using voice input.
            </p>

            <div className="mt-9 grid w-full grid-cols-1 gap-3 sm:grid-cols-2 text-left">
              {SUGGESTED_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => void sendMessage(item.prompt)}
                  className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 transition-colors hover:border-blue-500/70 dark:hover:border-blue-500/60 focus-visible:outline-2 focus-visible:outline-blue-600 cursor-pointer"
                >
                  <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {item.title}
                  </p>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6 px-4 sm:px-6 py-6 sm:py-8">
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isSpeaking = voice.speakingMessageId === msg.id;

              return (
                <article
                  key={msg.id}
                  className={cn('flex flex-col animate-message-in', isUser ? 'items-end' : 'items-start')}
                >
                  <div className="mb-1.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {isUser ? 'You' : 'PITECH AI'}
                    </span>
                    {!isUser && msg.model && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{msg.model}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimestamp(msg.createdAt)}
                    </span>
                  </div>

                  {isUser ? (
                    <div className="max-w-[88%] sm:max-w-[80%] rounded-2xl rounded-tr-sm bg-slate-900 dark:bg-blue-600 px-4 py-3 text-sm text-white leading-relaxed">
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="mb-2.5 flex flex-wrap gap-2 border-b border-white/15 pb-2">
                          {msg.attachments.map((att) => (
                            <span
                              key={att.fileId}
                              className="inline-flex items-center gap-1.5 text-xs text-slate-200"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="max-w-[200px] truncate">{att.fileName}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        'w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 sm:px-5 py-4 text-slate-800 dark:text-slate-100 transition-all duration-200',
                        msg.pending && 'animate-streaming-glow border-blue-400/50 dark:border-blue-500/40'
                      )}
                    >
                      {msg.error ? (
                        <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium">Unable to generate response</p>
                            <p className="mt-1 text-xs leading-relaxed opacity-90">{msg.error}</p>
                          </div>
                        </div>
                      ) : msg.content ? (
                        <MarkdownRenderer content={msg.content} />
                      ) : (
                        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 py-1">
                          <div className="flex items-center gap-1" aria-hidden="true">
                            <span className="h-2 w-2 rounded-full bg-blue-500 animate-typing-dot [animation-delay:0ms]" />
                            <span className="h-2 w-2 rounded-full bg-indigo-500 animate-typing-dot [animation-delay:150ms]" />
                            <span className="h-2 w-2 rounded-full bg-violet-500 animate-typing-dot [animation-delay:300ms]" />
                          </div>
                          <span className="font-medium bg-gradient-to-r from-blue-600 to-indigo-500 dark:from-blue-400 dark:to-indigo-400 bg-clip-text text-transparent">
                            Thinking &amp; crafting response…
                          </span>
                        </div>
                      )}

                      {!msg.pending && (
                        <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-slate-100 dark:border-slate-800/80 pt-2.5">
                          {msg.content && (
                            <button
                              type="button"
                              onClick={() => void handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copy
                                </>
                              )}
                            </button>
                          )}

                          {msg.content && voice.ttsSupported && (
                            <>
                              <button
                                type="button"
                                onClick={() => voice.speak(msg.id, msg.content)}
                                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                              >
                                {isSpeaking ? (
                                  voice.isPaused ? (
                                    <>
                                      <Play className="h-3.5 w-3.5 text-blue-600" />
                                      Resume
                                    </>
                                  ) : (
                                    <>
                                      <Pause className="h-3.5 w-3.5 text-blue-600" />
                                      Pause
                                    </>
                                  )
                                ) : (
                                  <>
                                    <Volume2 className="h-3.5 w-3.5" />
                                    Read aloud
                                  </>
                                )}
                              </button>
                              {isSpeaking && (
                                <button
                                  type="button"
                                  onClick={voice.stopSpeaking}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                                >
                                  <Square className="h-3 w-3" />
                                  Stop audio
                                </button>
                              )}
                            </>
                          )}

                          <button
                            type="button"
                            disabled={isStreaming}
                            onClick={() => handleRegenerate(idx)}
                            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Regenerate
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Composer Area */}
      <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131E] px-4 sm:px-6 py-3 sm:py-4">
        <div className="mx-auto max-w-3xl">
          {/* Attached Documents Strip + Quick Actions */}
          {attachments.length > 0 && (
            <div className="mb-3 space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B29] p-3">
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {attachments.map((docItem) => (
                  <div
                    key={docItem.fileId}
                    className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="max-w-[180px] truncate font-medium">{docItem.fileName}</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {docItem.fileType.toUpperCase()} · {formatBytes(docItem.sizeBytes ?? 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeAttachment(docItem.fileId)}
                      aria-label={`Remove ${docItem.fileName}`}
                      className="rounded p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Quick actions:</span>
                {(
                  [
                    ['summarize', 'Summarize'],
                    ['key_points', 'Extract key points'],
                    ['explain', 'Explain contents'],
                  ] as Array<[ChatMode, string]>
                ).map(([modeKey, label]) => (
                  <button
                    key={modeKey}
                    type="button"
                    disabled={isStreaming}
                    onClick={() =>
                      void sendMessage(
                        input.trim() || `Analyze the attached document(s).`,
                        modeKey
                      )
                    }
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-end gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] p-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 transition-shadow">
            <input
              ref={fileInputRef}
              type="file"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
              aria-label="Upload file"
            />
            <button
              type="button"
              disabled={uploadingFile || isStreaming}
              onClick={() => fileInputRef.current?.click()}
              title="Attach file (max 30 MB)"
              aria-label="Attach document"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {uploadingFile ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                voice.isListening
                  ? 'Listening… speak into your microphone'
                  : 'Message PITECH AI…'
              }
              aria-label="Message input"
              className="max-h-[180px] min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none leading-relaxed"
            />

            <button
              type="button"
              onClick={() => (voice.isListening ? voice.stopListening() : voice.startListening())}
              title={voice.isListening ? 'Stop recording' : 'Voice input (Speech-to-text)'}
              aria-label={voice.isListening ? 'Stop voice recording' : 'Start voice recording'}
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer',
                voice.isListening
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              {voice.isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop generation"
                title="Stop generation"
                className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-200 px-3.5 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                disabled={!input.trim()}
                onClick={() => void sendMessage()}
                aria-label="Send message"
                title="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {settings.sendWithEnter ? 'Enter to send · Shift+Enter for new line' : 'Click Send to submit'}
            </span>
            <span className="font-mono hidden sm:inline">PDF, DOCX, PPTX, CSV, TXT, JPG, PNG, JSON, MD · Max 30 MB</span>
          </div>
        </div>
      </div>
    </div>
  );
}
