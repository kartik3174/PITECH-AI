import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { requireAdmin, requireAuth, requireSuperAdmin, requireVerifiedAuth } from './server/auth.ts';
import { parseDocumentBuffer } from './server/documentParser.ts';
import {
  BASE_SYSTEM_INSTRUCTION,
  buildGroqMessages,
  createGroqCompletion,
  getDefaultModel,
  mapGroqError,
  streamGroqChat,
} from './server/groq.ts';
import { createRateLimiter } from './server/rateLimit.ts';
import { recordServerUsage } from './server/usage.ts';
import { getSupabaseAdminClient } from './server/supabase.ts';
import {
  chatRequestSchema,
  createConversationSchema,
  estimateTokens,
  MAX_UPLOAD_BYTES,
  sanitizeFileName,
  titleRequestSchema,
  updateConversationSchema,
  verifyFileMagicBytes,
} from './server/validation.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

const chatLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'chat',
});

const uploadLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 12,
  keyPrefix: 'upload',
});

const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 60,
  keyPrefix: 'api',
});

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self)');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Public health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'PITECH AI API',
      defaultModel: getDefaultModel(),
      provider: 'groq',
      timestamp: new Date().toISOString(),
    });
  });

  // Verify caller ID token
  app.get('/api/auth/verify', requireAuth, apiLimiter, (req, res) => {
    res.json({
      authenticated: true,
      user: req.authUser,
    });
  });

  // Streaming GroqCloud Chat Endpoint (SSE)
  app.post('/api/chat', requireVerifiedAuth, chatLimiter, async (req: Request, res: Response) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid chat request payload.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }

    const { message, history, documents, systemPrompt, mode } = parsed.data;
    const startedAt = Date.now();

    const combinedSystemInstruction = systemPrompt?.trim()
      ? `${BASE_SYSTEM_INSTRUCTION}\n\nAdditional user preferences:\n${systemPrompt.trim()}`
      : BASE_SYSTEM_INSTRUCTION;

    const chatMessages = buildGroqMessages(history, message, documents, mode);

    const upstreamAbort = new AbortController();
    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        upstreamAbort.abort();
      }
    });

    try {
      const activeModel = getDefaultModel();

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const writeEvent = (event: string, data: unknown) => {
        if (!clientClosed && !res.writableEnded) {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
      };

      writeEvent('meta', {
        provider: 'groq',
        model: activeModel,
        startedAt,
      });

      let outputText = '';
      for await (const delta of streamGroqChat({
        model: activeModel,
        systemInstruction: combinedSystemInstruction,
        messages: chatMessages,
      })) {
        if (clientClosed) break;
        outputText += delta;
        writeEvent('delta', { text: delta });
      }

      if (!clientClosed) {
        const promptInputText = JSON.stringify(chatMessages);
        const promptTokens = estimateTokens(promptInputText);
        const completionTokens = estimateTokens(outputText);
        void recordServerUsage({
          uid: req.authUser!.uid,
          provider: 'groq',
          model: activeModel,
          promptTokens: estimateTokens(promptInputText),
          completionTokens: estimateTokens(outputText),
          totalTokens: estimateTokens(promptInputText) + estimateTokens(outputText),
          latencyMs: Date.now() - startedAt,
          status: 'success',
          usageSource: 'estimated',
        });

        writeEvent('done', {
          model: activeModel,
          latencyMs: Date.now() - startedAt,
          promptTokens,
          completionTokens,
          tokenCount: promptTokens + completionTokens,
        });
        res.end();
      }
    } catch (error) {
      const mapped = mapGroqError(error);
      if (!res.headersSent) {
        res.status(mapped.status).json({
          error: mapped.message,
          code: mapped.code,
          latencyMs: Date.now() - startedAt,
        });
      } else if (!clientClosed && !res.writableEnded) {
        res.write(
          `event: error\ndata: ${JSON.stringify({
            error: mapped.message,
            code: mapped.code,
            status: mapped.status,
            latencyMs: Date.now() - startedAt,
          })}\n\n`
        );
        res.end();
      }
    }
  });

  // Auto-generate conversation title from first user prompt
  app.post('/api/title', requireAuth, chatLimiter, async (req: Request, res: Response) => {
    const parsed = titleRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid title request.', code: 'VALIDATION_ERROR' });
      return;
    }

    try {
      const model = getDefaultModel();
      const completionText = await createGroqCompletion({
        model,
        systemInstruction: 'Return only a plain, concise conversation title under 50 characters.',
        prompt: `Write a concise 3 to 6 word title (no quotes, no trailing punctuation, no markdown) for a chat that starts with:\n\n${parsed.data.message.slice(0, 600)}`,
      });

      const raw = completionText.trim().replace(/^["'`]+|["'`]+$/g, '').replace(/[.!?]+$/, '');
      if (!raw) {
        res.status(502).json({ error: 'Unable to generate title.', code: 'EMPTY_TITLE' });
        return;
      }

      res.json({ title: raw.slice(0, 80) });
    } catch (error) {
      const mapped = mapGroqError(error);
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  // Secure Document Upload & Text Extraction
  app.post(
    '/api/documents',
    requireAuth,
    uploadLimiter,
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              error: `File exceeds the maximum allowed size of ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`,
              code: 'FILE_TOO_LARGE',
            });
            return;
          }
          res.status(400).json({ error: err.message, code: 'UPLOAD_ERROR' });
          return;
        }
        if (err) {
          next(err);
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file provided. Attach a PDF, TXT, or DOCX file.', code: 'FILE_MISSING' });
        return;
      }

      const safeName = sanitizeFileName(file.originalname || 'document');
      const verifiedType = verifyFileMagicBytes(file.buffer, safeName);
      if (!verifiedType || (verifiedType !== 'pdf' && verifiedType !== 'txt' && verifiedType !== 'docx')) {
        res.status(400).json({
          error: 'Unsupported or invalid file content. Only PDF, TXT, and DOCX files are supported.',
          code: 'INVALID_FILE_TYPE',
        });
        return;
      }

      try {
        const parsed = await parseDocumentBuffer(file.buffer, verifiedType);
        const fileId = `doc_${crypto.randomBytes(8).toString('hex')}`;
        const uid = req.authUser!.uid;
        const mimeMap = {
          pdf: 'application/pdf',
          txt: 'text/plain',
          docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        } as const;

        res.status(201).json({
          fileId,
          fileName: safeName,
          fileType: verifiedType,
          mimeType: mimeMap[verifiedType],
          sizeBytes: file.size,
          storagePath: `users/${uid}/documents/${fileId}/${safeName}`,
          extractedText: parsed.text,
          characterCount: parsed.characterCount,
          pageCount: parsed.pageCount ?? null,
          truncated: parsed.truncated,
        });
      } catch (err) {
        res.status(422).json({
          error: err instanceof Error ? err.message : 'Unable to parse document content.',
          code: 'DOCUMENT_PARSE_ERROR',
        });
      }
    }
  );

  // Authenticated REST validation endpoints documenting client-side Firestore Rules persistence
  app.get('/api/conversations', requireAuth, apiLimiter, (req, res) => {
    res.json({
      persistence: 'supabase-postgres-rls',
      collection: 'conversations',
      uid: req.authUser!.uid,
      message: 'Conversations are stored in Supabase Postgres and protected by owner-scoped Row Level Security.',
    });
  });

  app.post('/api/conversations', requireAuth, apiLimiter, (req, res) => {
    const parsed = createConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation payload.', code: 'VALIDATION_ERROR' });
      return;
    }
    res.status(200).json({
      validated: true,
      persistence: 'supabase-postgres-rls',
      uid: req.authUser!.uid,
      conversation: parsed.data,
    });
  });

  app.patch('/api/conversations/:id', requireAuth, apiLimiter, (req, res) => {
    const id = req.params.id;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.', code: 'INVALID_ID' });
      return;
    }
    const parsed = updateConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload.', code: 'VALIDATION_ERROR' });
      return;
    }
    res.json({
      validated: true,
      persistence: 'supabase-postgres-rls',
      uid: req.authUser!.uid,
      id,
      updates: parsed.data,
    });
  });

  app.get('/api/usage', requireAuth, apiLimiter, (req, res) => {
    res.json({
      persistence: 'supabase-postgres-rls',
      collection: 'usage',
      uid: req.authUser!.uid,
      message: 'Usage metrics are stored in Supabase Postgres and protected by Row Level Security.',
    });
  });

  // Delete a conversation's messages while retaining the conversation.
  app.delete('/api/conversations/:id/messages', requireVerifiedAuth, apiLimiter, async (req: Request, res: Response) => {
    const conversationId = String(req.params.id || '').trim();
    const uid = req.authUser!.uid;
    const supabase = getSupabaseAdminClient();

    try {
      const { data: conversation, error: lookupError } = await supabase
        .from('conversations')
        .select('id')
        .eq('id', conversationId)
        .eq('uid', uid)
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (!conversation) {
        res.status(404).json({ error: 'Conversation not found.', code: 'NOT_FOUND' });
        return;
      }

      const { error: deleteError } = await supabase
        .from('messages')
        .delete()
        .eq('conversation_id', conversationId)
        .eq('uid', uid);
      if (deleteError) throw deleteError;

      const { error: updateError } = await supabase
        .from('conversations')
        .update({
          message_count: 0,
          last_message_preview: '',
          updated_at: new Date().toISOString(),
        })
        .eq('id', conversationId)
        .eq('uid', uid);
      if (updateError) throw updateError;

      res.json({ ok: true });
    } catch (error) {
      console.error('Failed to clear conversation messages:', error instanceof Error ? error.message : error);
      res.status(500).json({ error: 'Failed to clear messages.', code: 'CLEAR_FAILED' });
    }
  });

  // Delete a conversation; message rows are removed by the database foreign key.
  app.delete('/api/conversations/:id', requireVerifiedAuth, apiLimiter, async (req: Request, res: Response) => {
    const conversationId = String(req.params.id || '').trim();
    const uid = req.authUser!.uid;

    try {
      const { error } = await getSupabaseAdminClient()
        .from('conversations')
        .delete()
        .eq('id', conversationId)
        .eq('uid', uid);

      if (error) throw error;
      res.json({ ok: true });
    } catch (error) {
      console.error('Failed to delete conversation:', error instanceof Error ? error.message : error);
      res.status(500).json({ error: 'Failed to delete conversation.', code: 'DELETE_FAILED' });
    }
  });

  // Administrator overview is read only and requires an administrator profile.
  app.get('/api/admin/overview', requireAdmin, apiLimiter, async (_req: Request, res: Response) => {
    try {
      const supabase = getSupabaseAdminClient();
      const [profilesResult, usageResult] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('usage_logs').select('*').order('timestamp', { ascending: false }).limit(500),
      ]);

      if (profilesResult.error) throw profilesResult.error;
      if (usageResult.error) throw usageResult.error;

      const profiles = (profilesResult.data ?? []).map((row) => ({
        uid: row.id,
        email: row.email,
        displayName: row.display_name,
        photoURL: row.photo_url ?? undefined,
        role: row.role,
        jobTitle: row.job_title ?? undefined,
        organization: row.organization ?? undefined,
        settings: row.settings,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));

      const usageLogs = (usageResult.data ?? []).map((row) => ({
        id: row.id,
        uid: row.uid,
        provider: row.provider,
        model: row.model,
        tokenCount: row.token_count,
        promptTokens: row.prompt_tokens,
        completionTokens: row.completion_tokens,
        latencyMs: row.latency_ms,
        status: row.status,
        errorCode: row.error_code ?? undefined,
        timestamp: row.timestamp,
      }));

      res.json({
        users: profiles,
        usageLogs,
        adminUids: profiles.filter((profile) => profile.role !== 'user').map((profile) => profile.uid),
      });
    } catch (error) {
      console.error('Failed to load admin overview:', error instanceof Error ? error.message : error);
      res.status(500).json({ error: 'Unable to load administrator dashboard.', code: 'ADMIN_OVERVIEW_FAILED' });
    }
  });

  // Only a super administrator can grant or revoke ordinary administrator access.
  app.patch('/api/admin/users/:uid/role', requireSuperAdmin, apiLimiter, async (req: Request, res: Response) => {
    const targetUid = String(req.params.uid || '').trim();
    const role = req.body?.role;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUid)) {
      res.status(400).json({ error: 'Invalid user ID.', code: 'INVALID_USER_ID' });
      return;
    }
    if (targetUid === req.authUser!.uid) {
      res.status(400).json({ error: 'You cannot change your own administrator role.', code: 'SELF_ROLE_CHANGE' });
      return;
    }
    if (role !== 'user' && role !== 'admin') {
      res.status(400).json({ error: 'Role must be either user or admin.', code: 'INVALID_ROLE' });
      return;
    }

    try {
      const supabase = getSupabaseAdminClient();
      const { data: target, error: lookupError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', targetUid)
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (!target) {
        res.status(404).json({ error: 'User profile not found.', code: 'USER_NOT_FOUND' });
        return;
      }
      if (target.role === 'super_admin') {
        res.status(403).json({ error: 'A super-administrator role cannot be changed through this endpoint.', code: 'SUPER_ADMIN_PROTECTED' });
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .update({ role, updated_at: new Date().toISOString() })
        .eq('id', targetUid)
        .select('id, role')
        .single();

      if (error) throw error;
      res.json({ ok: true, uid: data.id, role: data.role });
    } catch (error) {
      console.error('Failed to update administrator role:', error instanceof Error ? error.message : error);
      res.status(500).json({ error: 'Unable to update administrator role.', code: 'ROLE_UPDATE_FAILED' });
    }
  });

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });



  // Centralized error handler (never leaks stack traces to clients)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[PITECH AI API Error]', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred.', code: 'INTERNAL_ERROR' });
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PITECH AI server running on http://localhost:${PORT}`);
  });
}

// Start server only when executed directly (allows importing createApp in tests)
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith(`${path.sep}server.ts`);

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start PITECH AI server:', err);
    process.exit(1);
  });
}
