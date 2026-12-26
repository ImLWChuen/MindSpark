# ADR-0003: Real Dexie/IndexedDB Offline-First Storage & Transactional Sync Outbox

**Status:** Accepted  
**Date:** 2026-12-26

## Context

`client/package.json` already declares `dexie` `^4.0.10`, and `README.md` describes IndexedDB storage, yet `client/src/data/database_adapter/index.ts`, `client/src/data/local_cache/index.ts`, and `client/src/service/sync_manager/index.ts` are empty placeholder files. Current offline persistence (`offlineQueue.ts`, `pausedSessions.ts`, `noteQueue.ts`) relies on `localStorage`, which has a ~5 MB synchronous limit, blocks the main thread, cannot store 10,000+ telemetry events reliably, and lacks transactional outbox semantics or dead-letter quarantine.

## Decision

1. **Real Versioned Dexie v4 Database (`MindSparkOfflineDb` in `client/src/data/database_adapter/`):**
   - Stores: `cachedProfiles`, `cachedPreferences`, `cachedAssignments`, `cachedActivities`, `cachedMedia`, `sessionCheckpoints`, `pendingEvents`, `pendingAttempts`, `pendingNotes`, and `deadLetterQueue`.
   - Partitioned by `accountId` (authenticated educator/admin user ID) and `studentId` so switching accounts never leaks cached learner data while preserving unsynced items safely scoped to their owning account.
   - Provides a temporary in-memory fallback adapter solely when `indexedDB` is unavailable (e.g., restricted private browsing or JSDOM test environments). When running in memory fallback mode, `OfflineSyncManager` exposes `storageMode: 'memory_fallback'` and `ConnectivityBanner` warns the user that unsynced events do not survive page reloads until reconnected.
2. **Local-First Write Path (`local_cache` + `sync_queue`):**
   - Every learning event is persisted locally in `pendingEvents` **before** any network call.
   - Active lessons, assignments, sensory preferences, and cached media records (`cachedMedia`) are stored locally; full prefetching of binary media blobs (`dataUrl`) before offline sessions is scoped by educator/asset cache hydration and gracefully falls back to bundled icons/symbols when uncached offline.
3. **Batch Sync Manager (`client/src/service/sync_manager/`):**
   - Flushes `pendingEvents` in batches of **up to 100 events** or after **5 seconds**, whichever comes first, plus continuation scheduling when draining large backlogs (> 50 batches), retry scheduling for the earliest `nextAttemptAt`, and account-session versioning to prevent cross-account bleed during account switches.
   - Uses capped exponential backoff with full jitter, bounded concurrency (1 active flush per account session), and strict HTTP error classification:
     - Network/408/429/5xx → retry with backoff (respecting `Retry-After`).
     - 401 → pause sync cleanly and await re-authentication without discarding events.
     - 400/422 permanent schema rejection → bisect batch down to single offending event(s) and move only invalid item(s) to `deadLetterQueue` (preserving the original event locally for inspection/replay plus a separate PII-free `payloadSummary` for logs); never silently drop or quarantine valid siblings.
   - Idempotent UUID `eventId` / `clientId` guarantees zero duplicates across retries and reconnects.

## Consequences

- Exceeds 10,000-event / 72-hour offline capacity without main-thread blocking in IndexedDB-capable browsers.
- Zero event loss and zero duplicate persisted rows across page reloads, browser restarts (when IndexedDB is available), and 1,000-event reconnect storms.
- Preserves existing `ui → service → data` architectural boundaries cleanly.
