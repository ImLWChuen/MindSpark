/**
 * client/src/service/assignment_service
 * Responsibility: Client-side assignment creation and student activity queue retrieval.
 */
import type { Assignment, CreateAssignmentInput } from '@shared/models/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export const CLIENT_ASSIGNMENT_SERVICE_PACKAGE = 'service.assignment_service';

export const assignmentService = {
  async assignActivity(input: CreateAssignmentInput): Promise<Assignment> {
    const res = await apiFetch<{ assignment: Assignment }>('/assignments', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.assignment;
  },
};
