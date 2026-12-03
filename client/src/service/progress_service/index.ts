/**
 * client/src/service/progress_service
 * Responsibility: Fetches educator dashboard summaries, progress reports, and session data.
 */
import type { DashboardSummaryResponse } from '@shared/types/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export const CLIENT_PROGRESS_SERVICE_PACKAGE = 'service.progress_service';

export const progressService = {
  async getDashboardSummary(): Promise<DashboardSummaryResponse> {
    return apiFetch<DashboardSummaryResponse>('/dashboard');
  },
};
