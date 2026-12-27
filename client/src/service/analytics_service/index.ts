/**
 * client/src/service/analytics_service
 * Responsibility: Client service for View B (Curriculum & Progress Analytics)
 * and View C (Behavioral & Sensory Telemetry).
 */
import type {
  BehavioralTelemetryResponse,
  CurriculumAnalyticsResponse,
  ReportRange,
} from '@shared/types/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export const analyticsService = {
  async getCurriculumAnalytics(
    range: ReportRange = '30d',
    options?: { week?: string; tz?: string },
  ): Promise<CurriculumAnalyticsResponse> {
    const params = new URLSearchParams({ range });
    if (options?.week) params.set('week', options.week);
    if (options?.tz) params.set('tz', options.tz);
    return apiFetch<CurriculumAnalyticsResponse>(`/analytics/curriculum?${params.toString()}`);
  },

  async getBehavioralTelemetry(
    range: ReportRange = '30d',
    options?: { week?: string; tz?: string },
  ): Promise<BehavioralTelemetryResponse> {
    const params = new URLSearchParams({ range });
    if (options?.week) params.set('week', options.week);
    if (options?.tz) params.set('tz', options.tz);
    return apiFetch<BehavioralTelemetryResponse>(`/analytics/behavioral?${params.toString()}`);
  },
};
