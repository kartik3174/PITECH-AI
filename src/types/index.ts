export type UserRole = 'user' | 'admin' | 'super_admin';
export type ThemeMode = 'light' | 'dark' | 'system';
export type AppView = 'chat' | 'settings' | 'admin';
export type ChatMode = 'chat' | 'summarize' | 'key_points' | 'explain';

export interface UserSettings {
  theme: ThemeMode;
  notificationsEnabled: boolean;
  sendWithEnter: boolean;
  autoTitleConversations: boolean;
  preferredModel: string;
  systemPrompt: string;
  voiceAutoSpeak: boolean;
  voiceURI: string;
  speechRate: number;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'light',
  notificationsEnabled: true,
  sendWithEnter: true,
  autoTitleConversations: true,
  preferredModel: 'groq',
  systemPrompt: '',
  voiceAutoSpeak: false,
  voiceURI: '',
  speechRate: 1.0,
};

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  jobTitle?: string;
  organization?: string;
  settings?: UserSettings;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface Conversation {
  id: string;
  uid: string;
  title: string;
  model: string;
  messageCount: number;
  lastMessagePreview: string;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface AttachmentMeta {
  fileId: string;
  fileName: string;
  fileType: 'pdf' | 'txt' | 'docx';
  sizeBytes?: number;
}

export interface UploadedDocument extends AttachmentMeta {
  mimeType: string;
  storagePath: string;
  extractedText: string;
  characterCount: number;
  pageCount?: number | null;
  truncated?: boolean;
}

export interface ChatMessage {
  id: string;
  uid: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  attachments?: AttachmentMeta[];
  createdAt?: string | Date;
  pending?: boolean;
  error?: string;
}

export interface UsageLog {
  id: string;
  uid: string;
  provider?: string;
  model: string;
  tokenCount: number;
  promptTokens?: number;
  completionTokens?: number;
  latencyMs?: number;
  status: 'success' | 'error' | 'cancelled';
  errorCode?: string;
  timestamp?: string | Date;
}

export interface StoredFileRecord {
  id: string;
  uid: string;
  conversationId?: string;
  fileName: string;
  fileType: 'pdf' | 'txt' | 'docx';
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  extractedText?: string;
  uploadedAt?: string | Date;
}
