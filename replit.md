# Voice AI Agent Builder Platform

## Overview

A production-ready multi-tenant Voice AI Agent Builder SaaS platform. Users can create AI voice agents, manage knowledge bases, import leads, run outbound call campaigns, and view analytics.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite, Tailwind CSS, shadcn/ui, Wouter, React Query, Recharts
- **Auth**: Session-based (cookie) with bcryptjs password hashing

## Structure

```text
artifacts-monorepo/
├── artifacts/
│   ├── api-server/         # Express API server
│   └── voice-agent-platform/  # React + Vite frontend
├── lib/
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
```

## Database Schema

- **users** — tenants with plan, credits, encrypted API keys
- **agents** — voice AI agent configurations (voice, LLM, STT, TTS, prompts)
- **knowledge_bases** + **knowledge_files** — RAG document storage
- **leads** — lead database with status tracking
- **campaigns** — outbound call campaign configs
- **call_sessions** + **transcript_turns** — call history and transcripts
- **credit_transactions** — billing ledger
- **sessions** — auth session table

## API Routes

All routes under `/api`:
- `GET/POST /auth/me|login|register|logout`
- `GET/POST/PUT/DELETE /agents`, `/agents/:id`
- `GET/POST/DELETE /knowledge`, `/knowledge/:id`
- `GET/POST/PUT/DELETE /leads`, `/leads/import`
- `GET/POST/PUT/DELETE /campaigns`, `/campaigns/:id/start|pause`
- `GET /calls`, `/calls/:id`, `POST /calls/:id/notes`
- `GET /analytics/summary|calls|credits`
- `GET /billing/usage|transactions`
- `GET/PUT /settings/profile|api-keys`

## Frontend Pages

- `/` — Landing page
- `/login`, `/register` — Auth pages
- `/app/dashboard` — Summary cards, recent calls, credits chart
- `/app/agents` — Agent list, `/app/agents/:id` — Agent builder (tabs)
- `/app/knowledge` — Knowledge base management
- `/app/leads` — Lead table with CSV import
- `/app/campaigns` — Campaign list; `/app/campaigns/:id` — Campaign detail (live progress, stats, SSE); `/app/campaigns/new` / `/app/campaigns/:id/edit` — Campaign builder
- `/app/calls/live` — Live calls page (real-time active calls with waveform visualization)
- `/app/calls` — Call history with transcript drawer
- `/app/analytics` — Charts (Recharts): calls/day, outcomes, sentiment, credits
- `/app/billing` — Plan info, usage, transaction history
- `/app/settings` — Profile, API keys, Team (coming soon), Webhooks

## Auth

Session-based auth using httpOnly cookies. Sessions stored in DB with 30-day expiry.
Demo account: `demo@auravoice.ai` / `demo123456`

## Environment Variables

- `DATABASE_URL` — Auto-provisioned by Replit
- `ENCRYPTION_MASTER_KEY` — For future API key encryption (currently stored as plaintext)

## Voice Pipeline (Future)

The voice pipeline (Twilio + WebSocket + Deepgram + OpenAI + ElevenLabs) requires a persistent server. This is scoped for Railway/Render deployment as it needs long-lived WebSocket connections beyond Vercel's edge limits.

## Running

- Backend: `pnpm --filter @workspace/api-server run dev`
- Frontend: `pnpm --filter @workspace/voice-agent-platform run dev`
- DB push: `pnpm --filter @workspace/db run push`
- Codegen: `pnpm --filter @workspace/api-spec run codegen`
