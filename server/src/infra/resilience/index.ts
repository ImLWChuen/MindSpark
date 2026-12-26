/**
 * server/src/infra/resilience
 * Responsibility: Serverless-friendly fault-tolerance primitives — bounded timeouts,
 * capped exponential backoff retries with jitter, lightweight circuit breaker, and
 * bounded concurrency helpers (no background intervals or timers left dangling).
 */
import { AppError, GatewayTimeoutError } from '@infra/error_handling/index.js';

const TRANSIENT_PRISMA_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2034']);
const TRANSIENT_NODE_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'EPIPE',
  'EAI_AGAIN',
]);

export function isTransientError(err: unknown): boolean {
  if (err instanceof AppError) {
    return err.retryable;
  }
  if (err && typeof err === 'object') {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string') {
      if (TRANSIENT_PRISMA_CODES.has(code) || TRANSIENT_NODE_CODES.has(code)) {
        return true;
      }
    }
    const name = (err as { name?: unknown }).name;
    if (name === 'PrismaClientInitializationError' || name === 'AbortError') {
      return true;
    }
  }
  return false;
}

/**
 * Races an async operation against a bounded timeout and clears the timer immediately
 * upon settlement so serverless invocations never retain dangling handles.
 */
export async function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  label = 'operation',
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new GatewayTimeoutError(`Operation "${label}" timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
    // Allow process exit in CLI/test contexts if settled externally
    if (typeof timer === 'object' && 'unref' in timer && typeof timer.unref === 'function') {
      timer.unref();
    }
  });

  try {
    return await Promise.race([operation, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (err: unknown, attempt: number) => boolean;
  sleep?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes an idempotent operation with capped exponential backoff and full jitter.
 * Strictly avoids retrying non-transient 4xx or domain validation errors.
 */
export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(10, options.baseDelayMs ?? 150);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 1500);
  const shouldRetry = options.shouldRetry ?? ((err) => isTransientError(err));
  const sleep = options.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        throw err;
      }
      const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitteredDelay = Math.max(10, Math.floor(Math.random() * expDelay));
      await sleep(jitteredDelay);
    }
  }
  throw lastError;
}

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  failureThreshold: number;
  cooldownMs: number;
  now?: () => number;
}

/**
 * Lightweight per-instance circuit breaker for non-critical outbound dependencies
 * (e.g., SMTP email delivery) so repeated outages fail fast instead of hanging handlers.
 */
export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAt = 0;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;

  constructor(options: CircuitBreakerOptions) {
    this.failureThreshold = Math.max(1, options.failureThreshold);
    this.cooldownMs = Math.max(1000, options.cooldownMs);
    this.now = options.now ?? (() => Date.now());
  }

  getState(): CircuitState {
    if (this.state === 'OPEN' && this.now() - this.openedAt >= this.cooldownMs) {
      return 'HALF_OPEN';
    }
    return this.state;
  }

  canExecute(): boolean {
    const current = this.getState();
    if (current === 'HALF_OPEN') {
      this.state = 'HALF_OPEN';
      return true;
    }
    return current === 'CLOSED';
  }

  recordSuccess(): void {
    this.state = 'CLOSED';
    this.consecutiveFailures = 0;
    this.openedAt = 0;
  }

  recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.state === 'HALF_OPEN' || this.consecutiveFailures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = this.now();
    }
  }

  reset(): void {
    this.state = 'CLOSED';
    this.consecutiveFailures = 0;
    this.openedAt = 0;
  }
}

/**
 * Maps an array asynchronously while bounding in-flight concurrency (preserves input order).
 * Ideal for multi-learner batch queries over Supabase Supavisor (`connection_limit=1`).
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await mapper(items[current], current);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}
