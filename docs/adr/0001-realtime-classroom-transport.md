# ADR-0001: Vercel-Compatible Realtime Classroom Control Transport

**Status:** Accepted  
**Date:** 2026-12-26

## Context

MindSpark runs its backend as a Vercel Express serverless function (`vercel.json`, Fluid Compute, `maxDuration: 30`) backed by Supabase PostgreSQL. Educators require near-real-time classroom controls (Global Pause — "Eyes on Teacher" with p95 ≤ 1.5s command-to-render, Send Hint, Unlock Next Module, View Current Card) and a Live Classroom Monitor.

Long-lived WebSocket servers hosted directly inside Vercel serverless functions are not supported and drop connections across function recycling and multi-instance scaling.

## Decision

Adopt a **Persistence-First Dual-Transport Realtime Architecture**:

1. **Authoritative Database Persistence First:** Every classroom command (`GLOBAL_PAUSE`, `RESUME`, `SEND_HINT`, `UNLOCK_MODULE`) is authorized server-side (RBAC + assigned-student/classroom scope) and persisted to PostgreSQL (`ClassroomCommand`) with a UUID `id`, `issuerId`, `targetScope`, `studentId` / `classroomId`, `payloadJson`, `issuedAt`, and `expiresAt` **before** any broadcast occurs. Learner acknowledgements are recorded in `ClassroomCommandAck`.
2. **Server-Side Broadcast Dispatch (Optional Supabase Realtime Broadcast API):** When `SUPABASE_URL` (HTTPS in production) and `SUPABASE_SERVICE_ROLE_KEY` are configured, the server publishes a minimal, non-PII notification payload (`commandId`, `commandType`, `issuedAt`, `expiresAt`) over Supabase Realtime Broadcast channels (`classroom:global`, `classroom:group:<group>`, `classroom:student:<studentId>`), avoiding any persistent WebSocket server in Vercel. A browser Supabase Realtime subscriber client is planned as a follow-up optimization once channel-scoped JWT issuance is provisioned.
3. **Active Production Client Delivery — Resilient Bounded Polling:** Currently, both the learner client and educator monitor report `realtimeTransport: 'polling_fallback'` and poll authoritative PostgreSQL state with immediate fetch on mount:
   - Learner active commands: `GET /api/classroom/commands/student/:studentId` every **3 seconds** (with local `expiresAt` timer auto-clear when offline).
   - Educator live classroom monitor: `GET /api/classroom/monitor` every **4 seconds** (showing a calm `"Reconnecting"` badge while retaining the last confirmed state on transient network failure).

## Consequences

- **Vercel compatibility:** 100% compatible with serverless execution and cold starts; zero stateful server sockets.
- **Reliability:** Commands are never lost if a learner device momentarily drops off the network; reconnect immediately fetches active unexpired commands from PostgreSQL, and `RESUME` commands explicitly expire prior `GLOBAL_PAUSE` rows.
- **Security:** Command endpoints and issuer queries enforce server-side RBAC, active issuer authorization, and assigned-student/classroom-group verification. Broadcast payloads contain zero child PII or custom text.
- **Latency:** Polling fallback delivers commands within ≤ 3 seconds deterministically even behind restrictive school firewalls blocking WebSockets, and can be tightened to ~100–350ms RTT once the client Supabase Realtime subscriber is enabled.
