# ADR-0003: Real Dexie/IndexedDB Offline-First Storage & Transactional Sync Outbox

**Status:** Accepted  
**Date:** 2026-12-26

## Context

`client/package.json` already declares `dexie` `^4.0.10`, and `README.md` describes IndexedDB storage, yet `client/src/data/database_adapter/index.ts`, `client/src/data/local_cache/index.ts`, and `client/src/service/sync_manager/index.ts` are empty placeholder files. Current offline persistence (`offlineQueue.ts`, `pausedSessions.ts`, `noteQueue.ts`) relies on `localStorage`, which has a ~5 MB synchronous limit, blocks the main thread, cannot store 10,000+ telemetry events reliably, and lacks transactional outbox semantics or dead-letter quarantine.

## Decision

1. **Real Versioned Dexie v4 Database (`MindSparkOfflineDb` in `client/src/data/database_adapter/`):**
   - Stores: `cachedProfiles`, `cachedPreferences`, `cachedAssignments`, `cachedActivities`, `cachedMedia`, `sessionCheckpoints`, `pendingEvents`, `pendingAttempts`, `pendingNotes`, `deadLetterQueue`, and `syncMeta`.
   - Partitioned by `accountScopeId` (authenticated educator/admin user ID) and `studentId` so switching accounts never leaks cached learner data while preserving unsynced items safely scoped to their owning account.
   - Provides a clean in-memory fallback adapter solely for non-IndexedDB environments (e.g., restricted private browsing or JSDOM without `indexedDB`) while using real IndexedDB in all standard browsers and `fake-indexeddb`/IndexedDB tests.
2. **Local-First Write Path (`local_cache` + `sync_queue`):**
   - Every learning event is persisted locally in `pendingEvents` **before** any network call.
   - Active lessons, assignments, sensory preferences, and media metadata are cached locally so learners continue seamlessly through full offline outages.
3. **Batch Sync Manager (`client/src/service/sync_manager/`):**
   - Flushes `pendingEvents` in batches of **up to 100 events** or after **5 seconds**, whichever comes first, plus immediate flush on `online` / `visibilitychange` / manual trigger.
   - Uses capped exponential backoff with full jitter, bounded concurrency (1 active flush per queue), and strict HTTP error classification:
     - Network/408/429/5xx → retry with backoff (respecting `Retry-After`).
     - 401 → pause sync cleanly and await re-authentication without discarding events.
     - 400/422 permanent schema rejection → move only the offending item(s) to `deadLetterQueue` with safe non-PII error metadata; never silently drop data or block valid events.
   - Idempotent UUID `eventId` / `clientId` guarantees zero duplicates across retries and reconnects.

## Consequences

- Exceeds 10,000-event / 72-hour offline capacity without main-thread blocking.
- Zero event loss and zero duplicate persisted rows across page reloads, browser restarts, and 1,000-event reconnect storms.
- Preserves existing `ui → service → data` architectural boundaries cleanly.
