import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { requireAuth, requireVerifiedAuth } from './server/auth.ts';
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
import { getFirestore } from 'firebase-admin/firestore';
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
      persistence: 'firestore-client-rules',
      collection: 'conversations',
      uid: req.authUser!.uid,
      message: 'Conversations are synced directly from Cloud Firestore under owner-enforced security rules.',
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
      persistence: 'firestore-client-rules',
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
      persistence: 'firestore-client-rules',
      uid: req.authUser!.uid,
      id,
      updates: parsed.data,
    });
  });

  app.delete('/api/conversations/:id', requireAuth, apiLimiter, (req, res) => {
    const id = req.params.id;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.', code: 'INVALID_ID' });
      return;
    }
    res.json({
      validated: true,
      persistence: 'firestore-client-rules',
      uid: req.authUser!.uid,
      id,
    });
  });

  app.get('/api/usage', requireAuth, apiLimiter, (req, res) => {
    res.json({
      persistence: 'firestore-client-rules',
      collection: 'usage',
      uid: req.authUser!.uid,
      message: 'Usage metrics are queried directly from Cloud Firestore under owner/admin security rules.',
    });
  });

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  app.delete('/api/conversations/:id/messages', requireVerifiedAuth, async (req: Request, res: Response) => {
    const convId = String(req.params.id || '').trim();
    const uid = req.authUser!.uid;
    try {
      const db = getFirestore();
      const convRef = db.collection('conversations').doc(convId);
      const convSnap = await convRef.get();
      if (!convSnap.exists || convSnap.data()?.uid !== uid) {
        res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN' });
        return;
      }
      const msgsRef = convRef.collection('messages');
      while (true) {
        const snap = await msgsRef.limit(400).get();
        if (snap.empty) break;
        const batch = db.batch();
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await convRef.update({ messageCount: 0, lastMessagePreview: '' });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to clear messages.', code: 'CLEAR_FAILED' });
    }
  });

  app.delete('/api/conversations/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
    const convId = String(req.params.id || '').trim();
    const uid = req.authUser!.uid;
    try {
      const db = getFirestore();
      const convRef = db.collection('conversations').doc(convId);
      const convSnap = await convRef.get();
      if (!convSnap.exists || convSnap.data()?.uid !== uid) {
        res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN' });
        return;
      }
      await db.recursiveDelete(convRef);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete conversation.', code: 'DELETE_FAILED' });
    }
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
