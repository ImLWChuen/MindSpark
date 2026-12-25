/**
 * server/src/service/search_service
 * Responsibility: Unified, authorization-scoped search across learners, activities,
 * educator observations, and progress reports.
 */
import type { UserRole } from '@shared/models/index.js';
import type { SearchResponse } from '@shared/types/search.types.js';
import {
  PrismaSearchRepository,
  type ISearchRepository,
} from '@data/repositories/search.repositories.js';

export const SEARCH_SERVICE_PACKAGE = 'service.search_service';

export class SearchService {
  constructor(private readonly repo: ISearchRepository) {}

  async search(
    actorId: string,
    actorRole: UserRole,
    query: string,
    limitPerGroup = 6,
  ): Promise<SearchResponse> {
    const normalized = query.trim().slice(0, 100);
    if (!normalized) {
      return {
        query: '',
        total: 0,
        groups: { learners: [], activities: [], notes: [], reports: [] },
      };
    }
    return this.repo.searchAuthorized(actorId, actorRole, normalized, limitPerGroup);
  }
}

export const searchService = new SearchService(new PrismaSearchRepository());
