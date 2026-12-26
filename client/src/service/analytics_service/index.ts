/**
 * client/src/service/analytics_service
 * Responsibility: Client service for View B (Curriculum & Progress Analytics),
 * View C (Behavioral & Sensory Telemetry), Report A (2-page Individual PDF),
 * and Report B (Class/Cohort Teaching PDF).
 */
import type {
  BehavioralTelemetryResponse,
  CurriculumAnalyticsResponse,
  ReportRange,
} from '@shared/types/index.js';
import { apiFetch, apiFetchBlob } from '@infra/authentication/index.js';
import { slugifyLearnerName } from '@shared/utils/reportWindow.js';

function triggerDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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

  async downloadIndividualTwoPagePdf(
    studentId: string,
    studentName: string,
    options?: { range?: ReportRange; week?: string; tz?: string },
  ): Promise<{ filename: string; size: number }> {
    const params = new URLSearchParams({ range: options?.range ?? '30d' });
    if (options?.week) params.set('week', options.week);
    if (options?.tz) params.set('tz', options.tz);
    const { blob } = await apiFetchBlob(
      `/analytics/students/${encodeURIComponent(studentId)}/report-a-pdf?${params.toString()}`,
      { expectedContentType: 'application/pdf' },
    );
    const filename = `mindspark-individual-report-${slugifyLearnerName(studentName)}-${options?.week ?? options?.range ?? '30d'}.pdf`;
    triggerDownload(blob, filename);
    return { filename, size: blob.size };
  },

  async downloadCohortTeachingPdf(options?: {
    range?: ReportRange;
    week?: string;
    tz?: string;
    groupAMin?: number;
    groupBMin?: number;
  }): Promise<{ filename: string; size: number }> {
    const params = new URLSearchParams({ range: options?.range ?? '30d' });
    if (options?.week) params.set('week', options.week);
    if (options?.tz) params.set('tz', options.tz);
    if (options?.groupAMin !== undefined) params.set('groupAMin', String(options.groupAMin));
    if (options?.groupBMin !== undefined) params.set('groupBMin', String(options.groupBMin));
    const { blob } = await apiFetchBlob(`/analytics/cohort/report-b-pdf?${params.toString()}`, {
      expectedContentType: 'application/pdf',
    });
    const filename = `mindspark-cohort-report-${options?.week ?? options?.range ?? '30d'}.pdf`;
    triggerDownload(blob, filename);
    return { filename, size: blob.size };
  },
};
