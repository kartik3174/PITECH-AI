# PITECH-AI Quality Assurance Test Plan

## 1. Test scope

Validate the React/Express application, Supabase Auth, Supabase Postgres Row Level Security, GroqCloud streaming, document parsing, and administrator controls.

## 2. Test matrix

| ID | Area | Test | Priority | Method |
|---|---|---|---|---|
| UT-01 | Validation | Valid/invalid chat request payloads | P0 | Automated |
| UT-02 | Validation | PDF/TXT/DOCX file type and size checks | P0 | Automated |
| UT-03 | Rate limiting | Enforce per-user and per-IP request limits | P0 | Automated |
| UT-04 | Supabase Auth | Email registration, login and session restore | P0 | Manual + integration |
| UT-05 | Supabase Auth | Email confirmation and password reset | P0 | Manual |
| UT-06 | OAuth | Google OAuth redirect and callback (only when enabled) | P1 | Manual |
| UT-07 | Database RLS | User A cannot read or update User B's profile | P0 | Supabase SQL/RLS test |
| UT-08 | Database RLS | User A cannot read, update or delete User B's conversations/messages | P0 | Supabase SQL/RLS test |
| UT-09 | Database RLS | User cannot elevate their own role | P0 | Supabase SQL/RLS test |
| UT-10 | GroqCloud | Multi-turn context replay and document prompt framing | P0 | Automated/manual |
| UT-11 | GroqCloud | 403/429/503/502 error mapping without key leakage | P0 | Automated |
| UT-12 | Admin RBAC | Non-admin cannot use admin endpoints | P0 | API integration |
| UT-13 | Admin RBAC | Admin cannot grant/revoke roles; super-admin can manage ordinary admins | P0 | API integration |
| E2E-01 | Auth | Register, confirm email, sign in and reload | Critical | Manual |
| E2E-02 | Chat | Send first prompt on Welcome Screen | Critical | Streamed Groq response appears and conversation saves |
| E2E-03 | Chat | Refresh browser and reopen a saved conversation | Critical | Full message history reloads from Supabase |
| E2E-04 | Chat Mgmt | Rename, search, clear, and delete a conversation | High | Sidebar and Postgres rows update |
| E2E-05 | Documents | Attach PDF/TXT/DOCX and summarize | High | Server validates file and extracts text |
| E2E-06 | Settings | Change theme, voice and profile values | Medium | Values persist across reloads |
| E2E-07 | Admin RBAC | Sign in as non-admin and request admin view/API | Critical | UI hides view and server rejects API |
| E2E-08 | Usage | Complete Groq request | High | Usage log appears in admin overview |
| E2E-09 | Deployment | Test API streaming on Vercel | Critical | SSE works through deployed function |

## 3. Security acceptance criteria

- The browser contains only the Supabase publishable/anon key.
- The Supabase service-role/secret key exists only in server-side environment variables.
- RLS is enabled on profiles, conversations, messages, files, and usage_logs.
- A user can access only their own rows.
- Administrator roles are changed only through the protected server API or trusted provisioning script.
- Chat API requests require a valid Supabase access token and verified email.
- GroqCloud API keys are never sent to the browser.
- Document uploads are size-limited, type-checked, and parsed in server memory.

## 4. Execution notes

- Apply the Supabase migration before running integration tests.
- Create at least two ordinary test accounts and one super-administrator account.
- Test row access using authenticated clients, not only the service-role key (which bypasses RLS).
- Use a separate staging Supabase project for test data.
- Capture screenshots, HTTP status codes, and relevant sanitized logs as evidence.
