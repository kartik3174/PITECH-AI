# PITECH-AI

**An AI-powered conversational assistant for learning, programming guidance, document assistance, and software-testing support.**

PITECH-AI is a full-stack web application with a React and TypeScript interface, an Express API, Firebase Authentication, and GroqCloud-powered chat generation.

> **Provider configuration:** The application source currently contains a GroqCloud integration. Keep the Groq API key in a server-side environment file; never commit real credentials.

## Contents

- [Overview](#overview)
- [Current architecture](#current-architecture)
- [Features reflected in the codebase](#features-reflected-in-the-codebase)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Prerequisites](#prerequisites)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [API endpoints](#api-endpoints)
- [Authentication and data persistence](#authentication-and-data-persistence)
- [Document handling](#document-handling)
- [Quality checks](#quality-checks)
- [Deployment notes](#deployment-notes)
- [Security notes](#security-notes)
- [Current implementation notes](#current-implementation-notes)
- [Internship context](#internship-context)
- [License](#license)

## Overview

PITECH-AI is intended to provide an interactive assistant experience for interns and developers. Users can ask technical questions, work through programming concepts, request help with software-testing scenarios, and use document-related chat modes.

The repository includes a browser-based React application, a Node.js/Express server, Firebase client authentication, Firestore-oriented conversation synchronization, document text extraction, and a server-side GroqCloud integration.

## Current architecture

```mermaid
flowchart TD
    U[User] --> UI[React + TypeScript UI]
    UI -->|Firebase ID token| API[Express API]
    API --> AUTH[Firebase Admin token verification]
    AUTH --> CHAT[Chat and document routes]
    CHAT --> GROQ[GroqCloud API]
    GROQ -->|streamed response| API
    API --> UI
    UI <--> FIRESTORE[Cloud Firestore via Firebase client SDK]
```

The chat endpoint streams server-generated responses using Server-Sent Events (SSE). The frontend consumes the stream and updates the conversation interface. Conversation persistence is handled by the Firebase client-side integration and Firestore security rules in this project.

## Features reflected in the codebase

The repository contains implementation for the following areas:

- Chat workspace with streamed assistant responses.
- Firebase Authentication integration and server-side ID-token verification.
- Firestore conversation hooks and security rules.
- Conversation title generation through the configured Groq model.
- Document upload and text extraction for supported PDF, TXT, and DOCX files.
- Document-aware chat modes, including summarization and question answering.
- Request validation, rate limiting, and upload size/type checks.
- Markdown and code response rendering.
- Theme, toast, and authentication contexts.
- Unit/component tests using Vitest and React Testing Library.

Feature behaviour should be verified in the running application and deployed environment before being described as production-ready.

## Technology stack

| Area | Technologies present in the repository |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| LLM inference | GroqCloud API via `groq-sdk` |
| Authentication | Firebase Authentication, Firebase Admin |
| Conversation data | Cloud Firestore |
| Validation | Zod |
| Document processing | `pdf-parse`, Mammoth |
| Upload handling | Multer |
| Testing | Vitest, React Testing Library, jsdom |
| Code quality | TypeScript, ESLint |
| Deployment configuration | Vercel configuration is present |

The project uses Vite, not Next.js, according to the current root `package.json` and `vite.config.ts`.

## Repository structure

```text
.
├── api/
│   └── index.js
├── docs/
│   └── qa/
│       └── TEST_PLAN.md
├── server/
│   ├── auth.ts
│   ├── documentParser.ts
│   ├── groq.ts
│   ├── rateLimit.ts
│   ├── validation.ts
│   └── vercel-entry.ts
├── src/
│   ├── components/
│   │   ├── admin/
│   │   ├── auth/
│   │   ├── chat/
│   │   ├── layout/
│   │   ├── settings/
│   │   └── ui/
│   ├── context/
│   ├── hooks/
│   ├── lib/
│   └── types/
├── tests/
├── .env.example
├── firestore.rules
├── storage.rules
├── package.json
├── server.ts
├── vite.config.ts
└── vitest.config.ts
```

## Prerequisites

- Node.js 22.x (the root package declares Node 22).
- npm.
- A Firebase project with Authentication and Firestore configured.
- A GroqCloud account and API key.
- Git.

## Local setup

1. Clone the repository:

   ```bash
   git clone https://github.com/kartik3174/PITECH-AI.git
   cd PITECH-AI
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a local environment file:

   **Windows PowerShell**
   ```powershell
   Copy-Item .env.example .env
   ```

   **macOS / Linux**
   ```bash
   cp .env.example .env
   ```

4. Add the required values to `.env`. Do not commit this file.

5. Start the development server:

   ```bash
   npm run dev
   ```

The server script starts the Express API and mounts Vite middleware in development. The default port is 3000 unless `PORT` is set.

## Environment variables

The committed `.env.example` provides the GroqCloud and application URL placeholders:

| Variable | Purpose |
|---|---|
| `GROQ_API_KEY` | Secret GroqCloud API key; server-side only |
| `GROQ_BASE_URL` | Groq API base URL |
| `GROQ_MODEL` | Model ID available to the GroqCloud project |
| `APP_URL` | Application URL used by deployment/configuration |

Example (replace the placeholder with your own key locally):

```env
GROQ_API_KEY="YOUR_GROQ_API_KEY"
GROQ_BASE_URL="https://api.groq.com/openai/v1"
GROQ_MODEL="openai/gpt-oss-20b"
APP_URL="http://localhost:3000"
```

The model ID must be enabled and available for the GroqCloud account. The server reads the API key from its environment; do not use a `VITE_` or other browser-exposed prefix for the secret.

Firebase client configuration is read by the Firebase client module. Consult `src/lib/firebase.ts` and configure the Firebase values required by that module in the local environment. Server-side token verification is implemented in `server/auth.ts`; configure the Firebase Admin credentials required there for the target environment. Never place private service-account keys in source control.

## API endpoints

The Express application in `server.ts` defines the following routes:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | API health and configured default model |
| GET | `/api/auth/verify` | Verify the authenticated Firebase user |
| POST | `/api/chat` | Authenticated streaming chat (SSE) |
| POST | `/api/title` | Generate a conversation title |
| POST | `/api/documents` | Authenticated document upload and text extraction |
| GET | `/api/conversations` | Return conversation persistence information |
| POST | `/api/conversations` | Validate a new conversation payload |
| PATCH | `/api/conversations/:id` | Validate conversation updates |
| DELETE | `/api/conversations/:id` | Validate a conversation deletion request |
| GET | `/api/usage` | Return usage persistence information |

Protected endpoints require a Firebase ID token in the `Authorization: Bearer <token>` header. The chat route streams events such as `meta`, `delta`, `done`, and `error`.

Example health check:

```bash
curl http://localhost:3000/api/health
```

Example authenticated chat request (replace the token with a short-lived Firebase ID token; do not publish it):

```bash
curl -N http://localhost:3000/api/chat \
  -H "Authorization: Bearer YOUR_FIREBASE_ID_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Explain boundary value analysis.",
    "history": [],
    "documents": [],
    "mode": "chat"
  }'
```

## Authentication and data persistence

- The frontend obtains a Firebase ID token for the signed-in user.
- Protected Express routes use Firebase Admin verification middleware.
- Firestore access is governed by the rules in `firestore.rules`.
- The client-side conversation hook is located at `src/hooks/useConversations.ts`.
- Review Firestore rules before deploying and test access using separate user accounts.

The conversation REST routes currently validate request data and describe client-side Firestore persistence; the client SDK and Firestore rules are responsible for the actual conversation synchronization.

## Document handling

The upload endpoint accepts supported PDF, TXT, and DOCX files. It uses an in-memory upload handler, file-size limits, filename sanitisation, file-content checks, and a document parser. Extracted text is returned to the client for use in document-aware chat requests.

Do not upload confidential or sensitive documents unless the deployment's data-handling and retention requirements have been reviewed.

## Quality checks

The root `package.json` defines these scripts:

```bash
npm run lint       # TypeScript type-check (tsc --noEmit)
npm test           # Vitest test suite
npm run build      # Vite production build
npm run lint:rules # ESLint Firestore rules configuration
```

Run the checks locally before submitting changes. This README does not claim that the checks have been run for every commit or deployment.

## Deployment notes

A Vercel configuration and serverless entry file are present in the repository. Before deployment:

1. Configure the environment variables in the hosting provider's project settings.
2. Set the GroqCloud key only as a server-side secret.
3. Configure Firebase authorised domains and production Firebase settings.
4. Review Firestore and Storage security rules.
5. Run the build and tests.
6. Verify the serverless route behaviour and streamed responses in the deployed environment.

The local development command uses the Express server in `server.ts`; confirm the production routing configuration in `vercel.json` and `server/vercel-entry.ts` before deployment.

## Security notes

- Never commit `.env`, `.env.local`, API keys, Firebase service-account JSON, or private keys.
- The repository's `.gitignore` excludes `.env*` while allowing `.env.example`.
- Keep GroqCloud API calls on the server.
- Keep Firebase Authentication and Firestore security rules enabled.
- Apply rate limits and validate user input; review limits for the production hosting topology.
- Rotate any credential that has been exposed in chat, logs, screenshots, or source control.

## Current implementation notes

- GroqCloud is the LLM provider referenced by the current server integration.
- The default model is controlled by `GROQ_MODEL`; the example value is a configuration example and must be confirmed as available in your account.
- Firebase conversation synchronisation is client-side under Firestore rules.
- Confirm all features and tests in the actual target environment before treating them as production-verified.

## Internship context

- **Organization:** PITECHPEDIA (OPC) Private Limited
- **Program:** Software Testing & QA Internship Program
- **Role:** Software Testing & QA Intern
- **Internship period:** 21 December 2026 – 10 January 2027
- **Project:** PITECH-AI – Intelligent AI Chatbot

## License

No open-source license is specified in the repository at the time this README was updated. All rights remain with the project owner unless a license is added.
