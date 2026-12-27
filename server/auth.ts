import type { NextFunction, Request, Response } from 'express';
import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'node:fs';
import path from 'node:path';

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

function loadProjectId(): string | null {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID;
  }
  if (firebaseConfig?.projectId && firebaseConfig.projectId !== 'remixed-project-id') {
    return firebaseConfig.projectId;
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
      return null;
    }
    return parsed.projectId;
  } catch {
    return null;
  }
}

function getFirebaseAdminAuth() {
  const projectId = loadProjectId();
  if (!projectId) {
    throw new Error('Firebase project configuration is missing or not provisioned.');
  }
  let app;
  if (getApps().length) {
    app = getApp();
  } else {
    const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (saJson) {
      const parsed = JSON.parse(saJson) as { private_key?: string; [key: string]: unknown };
      if (typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      app = initializeApp({
        credential: cert(parsed as ServiceAccount),
        projectId,
        ...(process.env.FIREBASE_STORAGE_BUCKET ? { storageBucket: process.env.FIREBASE_STORAGE_BUCKET } : {}),
      });
    } else {
      app = initializeApp({
        projectId,
        ...(process.env.FIREBASE_STORAGE_BUCKET ? { storageBucket: process.env.FIREBASE_STORAGE_BUCKET } : {}),
      });
    }
  }
  return getAuth(app);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentication required. Provide a valid Bearer ID token.',
      code: 'AUTH_MISSING',
    });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token || token.length < 20) {
    res.status(401).json({
      error: 'Invalid authentication token format.',
      code: 'AUTH_INVALID_FORMAT',
    });
    return;
  }

  try {
    // verifyIdToken without revocation check requires no IAM on any Firebase project
    const decoded = await getFirebaseAdminAuth().verifyIdToken(token);
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email ?? null,
      emailVerified: Boolean(decoded.email_verified),
      name: typeof decoded.name === 'string' ? decoded.name : null,
    };
    next();
  } catch {
    res.status(401).json({
      error: 'Authentication token is invalid or expired. Please sign in again.',
      code: 'AUTH_INVALID_TOKEN',
    });
  }
}

export function requireVerifiedAuth(req: Request, res: Response, next: NextFunction): void {
  void requireAuth(req, res, () => {
    if (!req.authUser?.emailVerified) {
      res.status(403).json({
        error: 'Email verification is required to access this resource.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }
    next();
  });
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  void requireVerifiedAuth(req, res, async () => {
    try {
      const userRecord = await getFirebaseAdminAuth().getUser(req.authUser!.uid);
      const claims = userRecord.customClaims || {};
      if (claims.admin !== true && claims.superAdmin !== true) {
        res.status(403).json({
          error: 'Administrator privileges required.',
          code: 'ADMIN_REQUIRED',
        });
        return;
      }
      next();
    } catch {
      res.status(403).json({
        error: 'Unable to verify administrator privileges.',
        code: 'ADMIN_CHECK_FAILED',
      });
    }
  });
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  void requireVerifiedAuth(req, res, async () => {
    try {
      const userRecord = await getFirebaseAdminAuth().getUser(req.authUser!.uid);
      const claims = userRecord.customClaims || {};
      if (claims.superAdmin !== true) {
        res.status(403).json({
          error: 'Super-administrator privileges required.',
          code: 'SUPER_ADMIN_REQUIRED',
        });
        return;
      }
      next();
    } catch {
      res.status(403).json({
        error: 'Unable to verify super-administrator privileges.',
        code: 'ADMIN_CHECK_FAILED',
      });
    }
  });
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'kartiksinghrajpoot2000@gmail.com';
