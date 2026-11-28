/**
 * server/src/infra/monitoring
 * Responsibility: Health checks, request latency tracking (p50/p95 per route), and operational telemetry.
 */
import type { NextFunction, Request, Response } from 'express';
import type { HealthCheckResponse } from '@shared/types/api.types.js';

export interface RouteMetricSummary {
  route: string;
  count: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
}

const routeSamples = new Map<string, number[]>();
const MAX_SAMPLES_PER_ROUTE = 1000;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = performance.now();
  res.on('finish', () => {
    const durationMs = Number((performance.now() - start).toFixed(2));
    const routeKey = `${req.method} ${req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path}`;
    const existing = routeSamples.get(routeKey) ?? [];
    existing.push(durationMs);
    if (existing.length > MAX_SAMPLES_PER_ROUTE) {
      existing.shift();
    }
    routeSamples.set(routeKey, existing);
  });
  next();
}

export function getRouteMetrics(): RouteMetricSummary[] {
  const summaries: RouteMetricSummary[] = [];
  for (const [route, samples] of routeSamples.entries()) {
    const sorted = [...samples].sort((a, b) => a - b);
    summaries.push({
      route,
      count: sorted.length,
      p50Ms: percentile(sorted, 50),
      p95Ms: percentile(sorted, 95),
      maxMs: sorted[sorted.length - 1] ?? 0,
    });
  }
  return summaries;
}

export function buildHealthPayload(dbConnected: boolean): HealthCheckResponse {
  return {
    status: dbConnected ? 'ok' : 'degraded',
    uptimeSeconds: Math.floor(process.uptime()),
    database: dbConnected ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  };
}
