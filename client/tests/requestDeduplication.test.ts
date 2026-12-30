import { describe, expect, it } from 'vitest';
import { dedupeRead } from '../src/infra/authentication/requestDeduplication.js';

describe('scoped read deduplication', () => {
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
});
