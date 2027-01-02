/**
 * Provision Supabase administrator roles using a server-only service key.
 * Usage: npm run set-admin -- <SUPABASE_USER_UUID> [--super-admin] [--revoke]
 */
import 'dotenv/config';
import { getSupabaseAdminClient } from '../server/supabase.ts';

async function main() {
  const [, , uid, ...flags] = process.argv;
  if (!uid) {
    console.error('Usage: npm run set-admin -- <SUPABASE_USER_UUID> [--super-admin] [--revoke]');
    process.exit(1);
  }

  const role = flags.includes('--revoke')
    ? 'user'
    : flags.includes('--super-admin')
      ? 'super_admin'
      : 'admin';

  const { data, error } = await getSupabaseAdminClient()
    .from('profiles')
    .update({ role, updated_at: new Date().toISOString() })
    .eq('id', uid)
    .select('id, role')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error('No Supabase profile found for user ID: ' + uid);

  console.log('Updated Supabase profile ' + data.id + ' to role: ' + data.role);
}

main().catch((error: unknown) => {
  console.error('Failed to update Supabase administrator role:', error instanceof Error ? error.message : error);
  process.exit(1);
});
