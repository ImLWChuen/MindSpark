# ADR-0001: Vercel-Compatible Realtime Classroom Control Transport

**Status:** Accepted  
**Date:** 2026-12-26

## Context

MindSpark runs its backend as a Vercel Express serverless function (`vercel.json`, Fluid Compute, `maxDuration: 30`) backed by Supabase PostgreSQL. Educators require near-real-time classroom controls (Global Pause — "Eyes on Teacher" with p95 ≤ 1.5s command-to-render, Send Hint, Unlock Next Module, View Current Card) and a Live Classroom Monitor.

Long-lived WebSocket servers hosted directly inside Vercel serverless functions are not supported and drop connections across function recycling and multi-instance scaling.

## Decision

Adopt a **Persistence-First Dual-Transport Realtime Architecture**:

1. **Authoritative Database Persistence First:** Every classroom command (`GLOBAL_PAUSE`, `RESUME`, `SEND_HINT`, `UNLOCK_MODULE`) is authorized server-side (RBAC + assigned-student/classroom scope) and persisted to PostgreSQL (`ClassroomCommand`) with a UUID `id`, `issuerId`, `targetScope`, `studentId` / `classroomId`, `payloadJson`, `issuedAt`, and `expiresAt` **before** any broadcast occurs. Learner acknowledgements are recorded in `ClassroomCommandAck`.
2. **Primary Push Transport — Supabase Realtime Broadcast (REST Broadcast API / Realtime Client):** When `SUPABASE_URL` and `SUPABASE_ANON_KEY` (plus server-side `SUPABASE_SERVICE_ROLE_KEY` for authenticated broadcast) are configured, the server publishes a minimal signed notification payload (`commandId`, `type`, `expiresAt`) over Supabase Realtime Broadcast channels scoped to authorized classroom/student topics, avoiding any persistent WebSocket server in Vercel.
3. **Zero-Config Resilient Fallback — Server-Sent Events (short-lived) & Bounded Adaptive Polling:** In local development, tests, or whenever Supabase Realtime is unreachable or disconnected, the client automatically shows a calm `"Reconnecting"` badge, retains the last confirmed state, and polls `GET /api/classroom/commands/active` with bounded adaptive intervals (1s active learner session, 3s educator monitor, capped exponential backoff on error).

## Consequences

- **Vercel compatibility:** 100% compatible with serverless execution and cold starts; zero stateful server sockets.
- **Reliability:** Commands are never lost if a learner device momentarily drops off the network; reconnect immediately fetches active unexpired commands from PostgreSQL.
- **Security:** Channel tokens and command endpoints enforce server-side RBAC and assigned-student verification. No child PII is emitted in broadcast metadata.
- **Latency:** Supabase Realtime Broadcast achieves ~100–350ms regional RTT (Singapore `ap-southeast-1`), well within the 1.5s p95 budget; bounded polling fallback guarantees deterministic delivery even behind restrictive school firewalls blocking WebSockets.
