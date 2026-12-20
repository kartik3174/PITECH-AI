# PITECH AI — QA Test Plan & Regression Documentation

## 1. Automated Test Coverage (Executed via `npm test`)
| Test ID | Area | Description | Priority | Status |
|---|---|---|---|---|
| UT-01 | Server Validation | Valid chat request schema accepted | P0 | Automated (`tests/validation.test.ts`) |
| UT-02 | Server Validation | Empty prompt and invalid model rejected | P0 | Automated (`tests/validation.test.ts`) |
| UT-03 | Security | Path traversal characters rejected in `conversationId` | P0 | Automated (`tests/validation.test.ts`) |
| UT-04 | File Security | Filename sanitization removes traversal & unsafe chars | P0 | Automated (`tests/validation.test.ts`) |
| UT-05 | File Security | PDF/DOCX/TXT verified via binary magic bytes | P0 | Automated (`tests/validation.test.ts`) |
| UT-06 | Client Validation | Login, register, forgot password, and title Zod schemas | P1 | Automated (`tests/validation.test.ts`) |
| UT-07 | Security | `isValidSafeUrl` blocks `javascript:` and `data:` URIs | P0 | Automated (`tests/validation.test.ts`) |
| UT-08 | Gemini Service | Multi-turn context replay & document prompt framing | P0 | Automated (`tests/gemini.test.ts`) |
| UT-09 | Error Handling | Gemini 403/429/503/502 error mapping without key leakage | P0 | Automated (`tests/gemini.test.ts`) |
| UT-10 | UI Components | `Logo` and `MarkdownRenderer` safe links & copy button | P1 | Automated (`tests/components.test.tsx`) |
| SR-01 | Firestore Rules | Static security audit via `npm run lint:rules` | P0 | Automated (`eslint firestore.rules`) |

## 2. Manual & E2E Test Cases (Requires Live Browser / Accounts)
| Test ID | Module | Steps | Expected Result | Severity |
|---|---|---|---|---|
| E2E-01 | Auth | Sign in with Google popup | Redirected to workspace; user profile created in `users/{uid}` | Critical |
| E2E-02 | Auth | Enable Email/Password in Firebase Console, register & verify email | Verification banner clears after reload; writes succeed | High |
| E2E-03 | Chat | Send first prompt on Welcome Screen | Streaming Gemini tokens appear; conversation auto-titles & saves | Critical |
| E2E-04 | Chat | Refresh browser and click saved conversation | Full message history reloads from Firestore | Critical |
| E2E-05 | Chat | Click **Stop** mid-stream | Stream halts immediately and partial response is preserved | High |
| E2E-06 | Chat | Click **Regenerate** on an assistant response | New response replaces previous reply with prior context | Medium |
| E2E-07 | Chat Mgmt | Rename, search, clear, and delete a conversation | Sidebar & Firestore update immediately | High |
| E2E-08 | Documents | Attach PDF/TXT/DOCX, click **Summarize** | Server validates magic bytes, extracts text, Gemini summarizes | High |
| E2E-09 | Documents | Upload spoofed `.pdf` containing plain text | Server returns HTTP 400 `INVALID_FILE_TYPE` | Critical |
| E2E-10 | Voice | Click mic button & dictate in Chrome/Edge | Recognized text inserts into chat composer | Medium |
| E2E-11 | Voice | Click **Read aloud** / **Pause** / **Stop audio** | Browser SpeechSynthesis plays, pauses, and stops cleanly | Low |
| E2E-12 | Settings | Switch theme, model, speech rate, and save profile | Changes persist in Firestore across reloads | Medium |
| E2E-13 | Admin RBAC | Sign in as non-admin and attempt admin view/read | Access denied in UI and rejected by Firestore rules | Critical |
| E2E-14 | API Auth | Send `POST /api/chat` without Bearer token | Server returns HTTP 401 `AUTH_MISSING` | Critical |

## 3. Bug Report Template
- **Bug ID**: `PITECH-BUG-XXX`
- **Title**: Concise summary of defect
- **Environment**: Browser, OS, Viewport, Account Role
- **Severity / Priority**: Critical / High / Medium / Low
- **Steps to Reproduce**: Numbered steps
- **Expected vs Actual Result**
- **Evidence**: Screenshot, network status, or Firestore error JSON
- **Status**: Open / In Progress / Verified Fixed / Regression Passed

## 4. External Setup Checklist
- **Email/Password Authentication**: Provisioning enables Google Sign-In by default. To enable email/password login and password reset, toggle **Email/Password** in Firebase Console → Authentication → Sign-in method.
- **Voice Recognition**: Verify Speech-to-Text manually in Chrome or Edge with microphone permission allowed.
