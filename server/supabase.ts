import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let publicClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

function getProjectUrl(): string {
  const url = process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim();
  if (!url) throw new Error('SUPABASE_URL is not configured on the server.');
  return url;
}

/** Anon/publishable client used only to verify caller access tokens. */
export function getSupabasePublicClient(): SupabaseClient {
  const key = process.env.SUPABASE_ANON_KEY?.trim() || process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!key) throw new Error('SUPABASE_ANON_KEY is not configured on the server.');

  if (!publicClient) {
    publicClient = createClient(getProjectUrl(), key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return publicClient;
}

/**
 * Server-only administrative client. The service-role/secret key bypasses RLS
 * and must never be exposed to browser code or a VITE_ environment variable.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SECRET_KEY?.trim();
  if (!key) throw new Error('Set SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) on the server.');

  if (!adminClient) {
    adminClient = createClient(getProjectUrl(), key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return adminClient;
}
