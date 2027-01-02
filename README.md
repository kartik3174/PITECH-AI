# PITECH-AI

**An AI-powered conversational assistant for learning, programming guidance, document assistance, and software-testing support.**

PITECH-AI is a full-stack web application built with React, TypeScript, Vite, Node.js, Express, Supabase Auth, Supabase Postgres, and GroqCloud.

The application uses **Supabase for authentication and application data** and **GroqCloud for AI responses**. It does not require Firebase or a Google Cloud backend. Google OAuth can be enabled as an optional sign-in method; email/password authentication works without Google OAuth credentials.

## Architecture

~~~mermaid
flowchart TD
  U[User] --> UI[React + TypeScript]
  UI --> AUTH[Supabase Auth]
  UI <--> DB[Supabase Postgres with RLS]
  UI --> API[Express API]
  AUTH -->|Supabase access token| API
  API -->|Verify token| AUTH
  API --> GROQ[GroqCloud]
  GROQ -->|Streamed response| API
  API --> UI
  API -->|Server-only service key| DB
~~~

- **Supabase Auth:** email/password registration, email confirmation, Google OAuth (optional), password reset, and user sessions.
- **Supabase Postgres:** user profiles, preferences, conversations, messages, uploaded-file metadata, and server-side AI usage logs.
- **Row Level Security (RLS):** authenticated users can only access their own profiles, chats, messages, and file metadata.
- **Express API:** verifies Supabase access tokens, streams chat responses, parses documents, and performs privileged admin operations.
- **GroqCloud:** generates assistant responses and conversation titles.
- **Vercel:** deployment configuration is included.

Document uploads are currently parsed in server memory. The app stores document metadata and extracted text in Postgres; it does not persist the original file bytes in object storage.

## Features

- Streaming assistant responses using Server-Sent Events (SSE).
- Email/password registration and login.
- Email confirmation and password-reset flows.
- Optional Google sign-in through Supabase OAuth.
- Persistent user profiles and application settings.
- Conversation history, rename, clear, and delete.
- PDF, TXT, and DOCX text extraction and document-aware chat modes.
- Protected administrator dashboard and usage metrics.
- Server-side rate limiting, request validation, and upload checks.
- Markdown and code response rendering.
- Unit/component tests using Vitest and React Testing Library.

## Technology stack

| Area | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| AI inference | GroqCloud API via groq-sdk |
| Authentication | Supabase Auth |
| Database | Supabase Postgres |
| Database security | PostgreSQL Row Level Security |
| Document processing | pdf-parse, Mammoth |
| Upload handling | Multer |
| Validation | Zod |
| Testing | Vitest, React Testing Library, jsdom |
| Deployment | Vercel |

## Repository structure

~~~text
.
├── api/
│   └── index.js
├── docs/
│   ├── PRODUCTION_SETUP.md
│   └── qa/
│       └── TEST_PLAN.md
├── scripts/
│   └── set-admin.ts
├── server/
│   ├── auth.ts
│   ├── documentParser.ts
│   ├── groq.ts
│   ├── rateLimit.ts
│   ├── supabase.ts
│   ├── usage.ts
│   └── vercel-entry.ts
├── src/
│   ├── components/
│   ├── context/
│   ├── hooks/
│   ├── lib/
│   │   ├── api.ts
│   │   └── supabase.ts
│   └── types/
├── supabase/
│   └── migrations/
│       └── 202612290001_initial_schema.sql
├── tests/
├── .env.example
├── package.json
├── server.ts
├── vite.config.ts
└── vercel.json
~~~

## Prerequisites

- Node.js 22.x
- npm
- A Supabase project
- A GroqCloud account and API key
- Git

## Supabase setup

1. Create a project at https://supabase.com/.
2. Open the project's SQL Editor.
3. Run the complete migration in supabase/migrations/202612290001_initial_schema.sql. It creates the required tables, signup profile trigger, indexes, RLS policies, and Realtime publication membership.
4. In Project Settings → API, copy the Project URL and publishable/anon key. Copy the service-role/secret key separately for the server only.
5. In Authentication → URL Configuration, set the Site URL and add your local and production callback URLs to the allowed redirect URLs. For local development, use http://localhost:3000; add your deployed Vercel origin for production.
6. In Authentication → Providers, enable Email. Google sign-in is disabled by default. Keep VITE_ENABLE_GOOGLE_SIGN_IN=false to use email/password only and avoid Google Cloud OAuth setup. To show the Google sign-in button, set VITE_ENABLE_GOOGLE_SIGN_IN=true, enable Google in Supabase Auth, and configure its Google OAuth client and authorized redirect URI.

The database migration creates each user's profile automatically when Supabase Auth creates the account. Do not manually create profile rows for new registrations.

## Local setup

1. Clone the repository:

   ~~~bash
   git clone https://github.com/kartik3174/PITECH-AI.git
   cd PITECH-AI
   ~~~

2. Install dependencies:

   ~~~bash
   npm install
   ~~~

3. Create your local environment file:

   **Windows PowerShell**
   ~~~powershell
   Copy-Item .env.example .env
   ~~~

   **macOS / Linux**
   ~~~bash
   cp .env.example .env
   ~~~

4. Fill in the Supabase and GroqCloud values in .env. Never commit this file.
5. Start the application:

   ~~~bash
   npm run dev
   ~~~

The Express server mounts Vite in development. The default port is 3000 unless PORT is set.

## Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| VITE_SUPABASE_URL | Browser | Supabase project URL |
| VITE_SUPABASE_PUBLISHABLE_KEY | Browser | Public publishable/anon key; protected by RLS |
| VITE_ENABLE_GOOGLE_SIGN_IN | Browser | Optional Google OAuth button; defaults to false |
| SUPABASE_URL | Server | Supabase project URL |
| SUPABASE_PUBLISHABLE_KEY | Server | Public key used to verify access tokens |
| SUPABASE_SECRET_KEY | Server only | Privileged database operations; bypasses RLS |
| GROQ_API_KEY | Server only | GroqCloud API key |
| GROQ_BASE_URL | Server | Groq API base URL |
| GROQ_MODEL | Server | Groq model ID |
| APP_URL | Deployment | Application base URL |
| UPSTASH_REDIS_REST_URL | Optional server | Distributed rate-limit Redis URL |
| UPSTASH_REDIS_REST_TOKEN | Optional server | Distributed rate-limit Redis token |

**Security:** Never add the Supabase service-role/secret key to a VITE_ variable, browser code, or source control. The browser only receives the publishable/anon key; RLS policies restrict its access.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | API health and configured model |
| GET | /api/auth/verify | Verify Supabase access token |
| POST | /api/chat | Authenticated streaming chat |
| POST | /api/title | Generate a conversation title |
| POST | /api/documents | Authenticated document parsing |
| GET | /api/conversations | Describe conversation persistence |
| POST | /api/conversations | Validate a conversation payload |
| PATCH | /api/conversations/:id | Validate conversation updates |
| DELETE | /api/conversations/:id | Delete an owned conversation |
| DELETE | /api/conversations/:id/messages | Clear messages from an owned conversation |
| GET | /api/usage | Describe usage persistence |
| GET | /api/admin/overview | Protected administrator overview |
| PATCH | /api/admin/users/:uid/role | Grant/revoke ordinary administrator role |

Protected endpoints require a Supabase access token in the Authorization: Bearer SUPABASE_ACCESS_TOKEN header. The chat endpoint streams events such as meta, delta, done, and error.

## Provision the first super administrator

1. Register and confirm the account in PITECH-AI.
2. In Supabase Authentication → Users, copy the account's UUID.
3. Configure SUPABASE_URL and SUPABASE_SECRET_KEY in your local .env.
4. Run:

   ~~~bash
   npm run set-admin -- <SUPABASE_USER_UUID> --super-admin
   ~~~

To grant an ordinary administrator:

~~~bash
npm run set-admin -- <SUPABASE_USER_UUID>
~~~

To revoke administrator access:

~~~bash
npm run set-admin -- <SUPABASE_USER_UUID> --revoke
~~~

The service key is server-only. The administrator API does not permit users to elevate their own role or grant another super-administrator.

## Deployment

1. Import the repository into Vercel.
2. Set the Vercel Build Command to npm run vercel-build (also configured in vercel.json).
3. Add all required Supabase and GroqCloud environment variables in Vercel Project Settings.
4. Add the production Vercel URL to Supabase Auth's allowed redirect URLs.
5. Run the SQL migration before deploying the application.
6. Verify email/password registration, OAuth if enabled, chat streaming, conversation persistence, document parsing, and admin access in the deployed environment.

## Migrating existing Firebase data

This code branch replaces Firebase with Supabase; it does not automatically transfer existing Firebase Auth users, passwords, Firestore conversations, or stored records. Existing Firebase data must be exported and imported separately. Passwords are not portable as plain text; users may need to reset their passwords or use an approved identity migration process.

## Quality checks

~~~bash
npm run lint
npm test
npm run build
npm run build:api
~~~

The CI workflow installs dependencies, runs TypeScript checks and tests, and builds the frontend and API. Run npm install after changing dependencies so npm refreshes package-lock.json before using npm ci in another environment.

## Internship context

- **Organization:** PITECHPEDIA (OPC) Private Limited
- **Program:** Software Testing & QA Internship Program
- **Role:** Software Testing & QA Intern
- **Internship period:** 21 December 2026 – 10 January 2027
- **Project:** PITECH-AI – Intelligent AI Chatbot

## License

No open-source license is specified. All rights remain with the project owner unless a license is added.
