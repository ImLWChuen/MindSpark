import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, clearScopedReadCache, tokenStorage } from '../src/infra/authentication/index.js';
import { ApiClientError } from '../src/infra/error_handling/index.js';
import { dedupeRead } from '../src/infra/authentication/requestDeduplication.js';

function makeJsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) },
    ...init,
  });
}

describe('scoped read deduplication', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clear();
    clearScopedReadCache();
  });

  it('shares an in-flight read for the same scope and URL', async () => {
    let calls = 0;
    let finish!: (value: string) => void;
    const request = () => {
      calls += 1;
      return new Promise<string>((resolve) => {
        finish = resolve;
      });
    };

    const first = dedupeRead('learner:a:GET:/me/assignments', undefined, request);
    const second = dedupeRead('learner:a:GET:/me/assignments', undefined, request);
    expect(calls).toBe(1);
    finish('assignments');
    await expect(Promise.all([first, second])).resolves.toEqual(['assignments', 'assignments']);
  });

  it('keeps a shared request alive while another caller still needs it', async () => {
    const firstController = new AbortController();
    let sharedSignal: AbortSignal | undefined;
    let finish!: (value: string) => void;
    const first = dedupeRead('learner:a:GET:/me/summary', firstController.signal, (signal) => {
      sharedSignal = signal;
      return new Promise<string>((resolve) => {
        finish = resolve;
      });
    });
    const firstResult = first.catch((error: unknown) => error);
    const second = dedupeRead('learner:a:GET:/me/summary', undefined, async () => 'unused');

    firstController.abort();
    expect(sharedSignal?.aborted).toBe(false);
    finish('summary');

    expect(await firstResult).toMatchObject({ name: 'AbortError' });
    await expect(second).resolves.toBe('summary');
  });

  it('does not share reads across learner scopes', async () => {
    let calls = 0;
    const request = async () => `read-${++calls}`;
    const values = await Promise.all([
      dedupeRead('learner:a:GET:/me/praise', undefined, request),
      dedupeRead('learner:b:GET:/me/praise', undefined, request),
    ]);
    expect(values).toEqual(['read-1', 'read-2']);
  });

  it('retries idempotent GET on 429 when Retry-After is within bounds, and fails fast on long windows', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        makeJsonResponse(
          { message: 'Rate limited' },
          { status: 429, headers: { 'Retry-After': '0' } },
        ),
      )
      .mockResolvedValueOnce(makeJsonResponse({ ok: true }));

    const result = await apiFetch<{ ok: boolean }>('/activities');
    expect(result).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Long Retry-After window (> getRetryMaxDelayMs) should fail fast without hammering server
    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse(
        { message: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      ),
    );
    await expect(apiFetch('/activities')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError && err.status === 429 && err.retryAfterSeconds === 60,
    );
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('caches opt-in GET responses per user session and invalidates on mutation or account switch', async () => {
    const baseUser = {
      id: 'edu-1',
      username: 'edu1',
      email: 'edu1@mindspark.my',
      fullName: 'Teacher One',
      role: 'EDUCATOR' as const,
      approvalStatus: 'APPROVED' as const,
      hasPassword: true,
      googleConnected: false,
      appleConnected: false,
      termsAcceptedVersion: null,
      privacyAcceptedVersion: null,
      legalAcceptedAt: null,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    tokenStorage.setSession('tok-1', 'ref-1', baseUser);

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeJsonResponse({ version: 1 }))
      .mockResolvedValueOnce(makeJsonResponse({ saved: true }))
      .mockResolvedValueOnce(makeJsonResponse({ version: 2 }))
      .mockResolvedValueOnce(makeJsonResponse({ version: 3 }));

    // First read fetches from network; second read hits opt-in scoped cache
    expect(await apiFetch<{ version: number }>('/activities', { cacheTtlMs: 30_000 })).toEqual({
      version: 1,
    });
    expect(await apiFetch<{ version: number }>('/activities', { cacheTtlMs: 30_000 })).toEqual({
      version: 1,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Any mutation invalidates scoped read cache
    await apiFetch('/activities', { method: 'POST', body: JSON.stringify({ title: 'New' }) });
    expect(await apiFetch<{ version: number }>('/activities', { cacheTtlMs: 30_000 })).toEqual({
      version: 2,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // Switching accounts isolates cache completely
    tokenStorage.setSession('tok-2', 'ref-2', {
      ...baseUser,
      id: 'edu-2',
      email: 'edu2@mindspark.my',
    });
    expect(await apiFetch<{ version: number }>('/activities', { cacheTtlMs: 30_000 })).toEqual({
      version: 3,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });
});
