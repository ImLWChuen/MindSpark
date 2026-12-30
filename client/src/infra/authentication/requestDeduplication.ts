type InflightRequest<T> = {
  controller: AbortController;
  promise: Promise<T>;
  subscribers: number;
  settled: boolean;
};

const inflightReads = new Map<string, InflightRequest<unknown>>();

/** Share idempotent reads by session and URL while keeping caller cancellation scoped. */
export function dedupeRead<T>(
  key: string,
  callerSignal: AbortSignal | null | undefined,
  request: (sharedSignal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (callerSignal?.aborted) {
    return Promise.reject(callerSignal.reason ?? new DOMException('Request aborted', 'AbortError'));
  }

  let entry = inflightReads.get(key) as InflightRequest<T> | undefined;
  if (!entry) {
    const controller = new AbortController();
    const created: InflightRequest<T> = {
      controller,
      promise: Promise.resolve(undefined as T),
      subscribers: 0,
      settled: false,
    };
    entry = created;
    inflightReads.set(key, created as InflightRequest<unknown>);
    created.promise = request(controller.signal).finally(() => {
      created.settled = true;
      if (inflightReads.get(key) === created) inflightReads.delete(key);
    });
  }

  entry.subscribers += 1;
  return new Promise<T>((resolve, reject) => {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      callerSignal?.removeEventListener('abort', onAbort);
      entry!.subscribers -= 1;
      if (entry!.subscribers === 0 && !entry!.settled) {
        if (inflightReads.get(key) === entry) inflightReads.delete(key);
        entry!.controller.abort();
      }
    };
    const onAbort = () => {
      release();
      reject(callerSignal?.reason ?? new DOMException('Request aborted', 'AbortError'));
    };

    callerSignal?.addEventListener('abort', onAbort, { once: true });
    entry!.promise.then(
      (value) => {
        if (released) return;
        release();
        resolve(value);
      },
      (error: unknown) => {
        if (released) return;
        release();
        reject(error);
      },
    );
  });
}
