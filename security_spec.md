# PITECH AI — Firestore Security Specification

## 1. Data Invariants
1. **Identity & Privilege Escalation**: Regular users may only create their own `/users/{uid}` profile with `role == 'user'`. They can never set `role == 'admin'` or create/delete documents in `/admins/{uid}`. Admin privileges derive strictly from the verified bootstrap email (`kartiksinghrajpoot2000@gmail.com` with `email_verified == true`) or membership in `/admins/{uid}`.
2. **PII Isolation**: `/users/{uid}` contains email and profile information and is readable only by its owner (`request.auth.uid == uid`) or an admin (`isAdmin()`).
3. **Private Conversations**: `/conversations/{conversationId}` and all nested `/messages/{messageId}` are strictly accessible only to the conversation owner (`uid == request.auth.uid`). Even administrators cannot list or read other users' private conversation content.
4. **Master Gate Sync**: Every read, list, create, and delete inside `/conversations/{conversationId}/messages/{messageId}` verifies the parent conversation's existence and `uid == request.auth.uid`.
5. **Immutable Audit Logs**: `/usage/{usageId}` entries can be created by the verified caller for their own `uid` with `timestamp == request.time`, and can never be updated or deleted from client SDKs.
6. **Strict Boundaries & Temporal Integrity**: All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` chars. All string fields enforce `.size()` bounds. All `createdAt`, `updatedAt`, `uploadedAt`, and `timestamp` fields enforce `== request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Assigned Admin on Signup**: `POST /users/u1` with `{ role: "admin", ... }` -> DENIED
2. **Role Escalation Update**: `PATCH /users/u1` with `{ role: "admin" }` -> DENIED
3. **Spoofed Admin Email**: `request.auth.token.email = "kartiksinghrajpoot2000@gmail.com"`, `email_verified = false` -> DENIED
4. **Cross-User Profile Read (PII Leak)**: `u2` reads `/users/u1` -> DENIED
5. **Cross-User Conversation Read**: `u2` reads `/conversations/c1` (owned by `u1`) -> DENIED
6. **Cross-User Conversation List Without Filter**: `u2` lists `/conversations` without `where('uid', '==', 'u2')` -> DENIED
7. **Orphan Message Write**: `u1` creates `/conversations/missing/messages/m1` -> DENIED
8. **Shadow Field Injection**: `u1` creates `/conversations/c1` with extra `{ isVerified: true }` -> DENIED
9. **ID Poisoning**: `u1` creates `/conversations/` + `'a'.repeat(500)` -> DENIED
10. **Forged Timestamp**: `u1` creates `/conversations/c1` with `createdAt: "2020-01-01"` -> DENIED
11. **Message Content Tampering**: `u1` updates `/conversations/c1/messages/m1` -> DENIED
12. **Usage Log Forgery / Deletion**: `u1` deletes `/usage/log1` or creates `/usage/log1` with `uid: "u2"` -> DENIED
