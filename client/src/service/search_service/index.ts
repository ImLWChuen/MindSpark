/**
 * client/src/service/search_service
 * Responsibility: Queries the unified, authorization-scoped workspace search endpoint.
 */
import type { SearchResponse } from '@shared/types/search.types.js';
import { apiFetch } from '@infra/authentication/index.js';

export const CLIENT_SEARCH_SERVICE_PACKAGE = 'service.search_service';

export const searchService = {
  async search(query: string, limit = 6, signal?: AbortSignal): Promise<SearchResponse> {
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        query: '',
        total: 0,
        groups: { learners: [], activities: [], notes: [], reports: [] },
      };
    }
    const params = new URLSearchParams({ q: trimmed, limit: String(limit) });
    return apiFetch<SearchResponse>(`/search?${params.toString()}`, { signal });
  },
};
