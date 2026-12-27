# PITECH-AI Production Setup Guide

## 1. Environment Variables
Configure the following in `.env` (local) and **Vercel → Project Settings → Environment Variables** (production):
- `GROQ_API_KEY` — GroqCloud API key
- `GROQ_BASE_URL` — `https://api.groq.com/openai/v1`
- `GROQ_MODEL` — e.g. `openai/gpt-oss-20b`
- `APP_URL` — `http://localhost:3000` (local) or `https://your-app.vercel.app` (prod)
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` — Upstash Redis REST credentials for distributed rate limiting
- `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_SERVICE_ACCOUNT_JSON` — Firebase Admin SDK credentials

## 2. Provisioning the First Super-Administrator
```bash
npx tsx scripts/set-admin.ts <FIREBASE_USER_UID> --super-admin
```
To revoke:
```bash
npx tsx scripts/set-admin.ts <FIREBASE_USER_UID> --revoke
```

## 3. Verification Commands
```bash
npm ci
npm run lint
npm test
npm run build
npm run build:api
```
