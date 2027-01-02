import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdminClient, getSupabasePublicClient } from './supabase';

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

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentication required. Provide a valid Supabase access token.',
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
    const { data, error } = await getSupabasePublicClient().auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({
        error: 'Authentication token is invalid or expired. Please sign in again.',
        code: 'AUTH_INVALID_TOKEN',
      });
      return;
    }

    const metadata = data.user.user_metadata ?? {};
    req.authUser = {
      uid: data.user.id,
      email: data.user.email ?? null,
      emailVerified: Boolean(data.user.email_confirmed_at),
      name: typeof metadata.display_name === 'string'
        ? metadata.display_name
        : typeof metadata.full_name === 'string'
          ? metadata.full_name
          : null,
    };
    next();
  } catch (error) {
    console.error('Supabase token verification failed:', error instanceof Error ? error.message : error);
    res.status(503).json({
      error: 'Authentication service is unavailable. Check the Supabase server configuration.',
      code: 'AUTH_SERVICE_UNAVAILABLE',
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

async function hasRole(uid: string, acceptedRoles: string[]): Promise<boolean> {
  const { data, error } = await getSupabaseAdminClient()
    .from('profiles')
    .select('role')
    .eq('id', uid)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data && acceptedRoles.includes(String(data.role)));
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  void requireVerifiedAuth(req, res, () => {
    void hasRole(req.authUser!.uid, ['admin', 'super_admin'])
      .then((allowed) => {
        if (!allowed) {
          res.status(403).json({ error: 'Administrator privileges required.', code: 'ADMIN_REQUIRED' });
          return;
        }
        next();
      })
      .catch((error: unknown) => {
        console.error('Supabase administrator check failed:', error instanceof Error ? error.message : error);
        res.status(503).json({ error: 'Unable to verify administrator privileges.', code: 'ADMIN_CHECK_FAILED' });
      });
  });
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  void requireVerifiedAuth(req, res, () => {
    void hasRole(req.authUser!.uid, ['super_admin'])
      .then((allowed) => {
        if (!allowed) {
          res.status(403).json({ error: 'Super-administrator privileges required.', code: 'SUPER_ADMIN_REQUIRED' });
          return;
        }
        next();
      })
      .catch((error: unknown) => {
        console.error('Supabase super-admin check failed:', error instanceof Error ? error.message : error);
        res.status(503).json({ error: 'Unable to verify administrator privileges.', code: 'ADMIN_CHECK_FAILED' });
      });
  });
}
