import type { Response } from 'express';

export function setServerTiming(
  res: Response,
  phases: {
    authMs?: number;
    queryMs?: number;
    serializeMs?: number;
    details?: Record<string, number>;
  },
): void {
  const parts = [
    `auth;dur=${Math.max(0, phases.authMs ?? 0).toFixed(1)}`,
    `query;dur=${Math.max(0, phases.queryMs ?? 0).toFixed(1)}`,
    `serialize;dur=${Math.max(0, phases.serializeMs ?? 0).toFixed(1)}`,
    ...Object.entries(phases.details ?? {}).map(
      ([name, duration]) => `${name};dur=${Math.max(0, duration).toFixed(1)}`,
    ),
  ];
  res.setHeader('Server-Timing', parts.join(', '));
}
