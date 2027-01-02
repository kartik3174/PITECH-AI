# PITECH-AI Production Setup (Supabase)

## 1. Create the Supabase project

1. Create a Supabase project.
2. Open SQL Editor and run the migration at supabase/migrations/202612290001_initial_schema.sql.
3. In Authentication → URL Configuration, set the production Site URL and add the local and deployed origins to the allowed redirect URLs.
4. Enable Email authentication. Enable Google OAuth only if the Google sign-in option is required; configure its OAuth client and callback URI separately.

The migration creates profiles automatically from new Supabase Auth users. It also enables Row Level Security for profiles, conversations, messages, files, and usage logs.

## 2. Environment variables

Set these values in .env locally and in Vercel Project Settings → Environment Variables:

- VITE_SUPABASE_URL — Supabase project URL, browser-visible.
- VITE_SUPABASE_PUBLISHABLE_KEY — publishable/anon key, browser-visible and protected by RLS.
- VITE_ENABLE_GOOGLE_SIGN_IN — set to false for email/password only; set true only after configuring Google OAuth in Supabase and Google Cloud.
- SUPABASE_URL — Supabase project URL for the server.
- SUPABASE_PUBLISHABLE_KEY — publishable/anon key used by the server for access-token verification.
- SUPABASE_SECRET_KEY — server-only privileged key; never expose it to the browser or commit it.
- GROQ_API_KEY — GroqCloud API key.
- GROQ_BASE_URL — usually https://api.groq.com/openai/v1.
- GROQ_MODEL — an enabled Groq model ID.
- APP_URL — local or deployed application URL.
- UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN — optional distributed rate limiting.

Do not prefix the service-role key with VITE_. Browser code must never receive this key because it bypasses RLS.

## 3. Provision the first super administrator

1. Register an account in the application and verify its email.
2. Copy the matching UUID from Supabase Authentication → Users.
3. Ensure SUPABASE_URL and SUPABASE_SECRET_KEY are configured in the local .env.
4. Run:

~~~bash
npm run set-admin -- <SUPABASE_USER_UUID> --super-admin
~~~

Grant or revoke an ordinary admin with:

~~~bash
npm run set-admin -- <SUPABASE_USER_UUID>
npm run set-admin -- <SUPABASE_USER_UUID> --revoke
~~~

## 4. Deployment

- Set Vercel Build Command to npm run vercel-build (configured in vercel.json).
- Add all required environment variables to the production environment.
- Add the deployed domain to Supabase Auth's allowed redirect URLs.
- Run the SQL migration before deploying the app.
- Verify login, email verification, Google OAuth if enabled, chat streaming, saved conversations, document extraction, and admin operations.

## 5. Data migration note

Switching the application code does not copy Firebase users or Firestore records into Supabase. Plan a separate export/import if existing conversations or profiles must be retained. User passwords cannot be exported as readable text; arrange password resets or a supported identity migration.

## 6. Verification

~~~bash
npm install
npm run lint
npm test
npm run build
npm run build:api
~~~

The repository's CI uses npm install so it can resolve the updated dependency set. Run npm install locally to refresh package-lock.json before relying on npm ci.
