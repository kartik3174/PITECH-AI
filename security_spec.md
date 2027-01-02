# PITECH-AI — Supabase Security Specification

## 1. Authentication

Supabase Auth issues access tokens for authenticated users. The Express API verifies each bearer token through Supabase Auth and attaches the trusted user ID, email, verification state, and display name to the request.

Protected chat and destructive endpoints require a verified email address. Administrator endpoints additionally check the user's role from the server-side profiles table.

## 2. Browser/server key separation

- Browser: Supabase project URL and publishable/anon key only.
- Server: Supabase URL, publishable/anon key for access-token validation, and service-role/secret key for privileged operations.
- Never expose the service-role/secret key through a VITE_ variable, client bundle, source control, screenshots, or logs.

The service-role key bypasses Row Level Security and is only used in trusted server modules and the administrator provisioning script.

## 3. Row Level Security

RLS is enabled for all application tables:

| Table | Owner permissions | Administrator permissions |
|---|---|---|
| profiles | Read/update own row; cannot change own role | Read all profiles |
| conversations | Read/insert/update/delete own rows | No browser bypass; server admin key only |
| messages | Read/insert/update/delete messages belonging to own conversations | No browser bypass; server admin key only |
| files | Read/insert/update/delete own metadata | No browser bypass; server admin key only |
| usage_logs | Read own usage rows | Read through protected admin API |

Message policies require both the message UID and parent conversation owner to match the authenticated user. File metadata policies also verify that an optional conversation belongs to the same user.

## 4. Role management

- New profiles are created by a security-definer trigger attached to auth.users.
- New profiles always receive the user role.
- Users cannot insert arbitrary profiles or change their own role.
- A super-administrator is provisioned using the server-side set-admin script.
- The protected admin API allows a super-administrator to grant or revoke ordinary administrator roles.
- The API refuses self-role changes and does not allow a user to assign the super_admin role to another account.

## 5. Application/API controls

- Chat and admin APIs require Supabase access tokens.
- Chat and destructive endpoints require verified email.
- Server-side rate limits and Zod request validation are retained.
- File upload type, signature and size are checked before document parsing.
- GroqCloud requests remain server-side.
- Usage telemetry is written by the server and read by administrators through the protected API.

## 6. Operational requirements

- Apply and review the SQL migration in a dedicated Supabase project before production.
- Test RLS using two normal accounts.
- Keep secrets in local environment files and deployment secret settings.
- Rotate any credential accidentally exposed in source control or logs.
- Do not use the service-role key for browser or end-user operations.
