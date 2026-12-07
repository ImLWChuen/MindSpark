import type { SubmitAttemptInput } from '@shared/models/index.js';

const OFFLINE_QUEUE_KEY = 'ppdk_offline_attempt_queue';
let memoryQueue: SubmitAttemptInput[] = [];

function hasLocalStorage(): boolean {
    return (
        typeof globalThis.localStorage?.getItem === 'function' &&
        typeof globalThis.localStorage?.setItem === 'function'
    );
}

function readQueue(): SubmitAttemptInput[] {
    if (!hasLocalStorage()) {
        return [...memoryQueue];
    }
    const raw = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as SubmitAttemptInput[]) : [];
    } catch {
        return [];
    }
}

function writeQueue(items: SubmitAttemptInput[]): void {
    if (!hasLocalStorage()) {
        memoryQueue = [...items];
        return;
    }
    globalThis.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
}

export function getOfflineAttemptQueue(): SubmitAttemptInput[] {
    return readQueue();
}

export function enqueueOfflineAttempt(input: SubmitAttemptInput): SubmitAttemptInput[] {
    const queue = readQueue();
    const exists = queue.some((item) => item.clientId === input.clientId);
    const next = exists
        ? queue.map((item) => (item.clientId === input.clientId ? input : item))
        : [...queue, input];
    writeQueue(next);
    return next;
}

export function removeOfflineAttempt(clientId: string): SubmitAttemptInput[] {
    const next = readQueue().filter((item) => item.clientId !== clientId);
    writeQueue(next);
    return next;
}

export function clearOfflineAttemptQueue(): void {
    writeQueue([]);
}