/**
 * Secure Firebase custom-claims provisioning script.
 * Usage: npx tsx scripts/set-admin.ts <uid> [--super-admin] [--revoke]
 */
import 'dotenv/config';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

async function main() {
  const [, , uid, ...flags] = process.argv;
  if (!uid) {
    console.error('Usage: npx tsx scripts/set-admin.ts <uid> [--super-admin] [--revoke]');
    process.exit(1);
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!getApps().length) {
    initializeApp(projectId ? { projectId } : undefined);
  }

  const user = await getAuth().getUser(uid);
  const existingClaims = user.customClaims || {};
  const revoke = flags.includes('--revoke');
  const superAdmin = flags.includes('--super-admin');
  const claims = revoke
    ? { ...existingClaims, admin: false, superAdmin: false }
    : { ...existingClaims, admin: true, superAdmin };

  await getAuth().setCustomUserClaims(uid, claims);
  console.log(`Updated custom claims for ${uid}:`, claims);
}

main().catch((err) => {
  console.error('Failed to update custom claims:', err instanceof Error ? err.message : err);
  process.exit(1);
});
