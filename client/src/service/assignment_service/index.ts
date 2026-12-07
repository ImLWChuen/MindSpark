/**
- client/src/service/assignment_service
- Responsibility: Client-side assignment creation and student activity queue retrieval.
 */
import type { Assignment, CreateAssignmentInput } from '@shared/models/index.js';
import { apiFetch } from '@infra/authentication/index.js';

export const CLIENT_ASSIGNMENT_SERVICE_PACKAGE = 'service.assignment_service';

export const assignmentService = {
  async listStudentQueue(studentId: string): Promise<Assignment[]> {
    const res = await apiFetch<{ assignments: Assignment[] }>(
      `/assignments/student/${encodeURIComponent(studentId)}`,
    );
    return res.assignments;
  },

  async assignActivity(input: CreateAssignmentInput): Promise<Assignment> {
    const res = await apiFetch<{ assignment: Assignment }>('/assignments', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.assignment;
  },

  async reorderStudentQueue(
    studentId: string,
    orderedAssignmentIds: string[],
  ): Promise<Assignment[]> {
    const res = await apiFetch<{ assignments: Assignment[] }>(
      `/assignments/student/${encodeURIComponent(studentId)}/reorder`,
      {
        method: 'PATCH',
        body: JSON.stringify({ orderedAssignmentIds }),
      },
    );
    return res.assignments;
  },

  async removeAssignment(assignmentId: string): Promise<void> {
    await apiFetch<void>(`/assignments/${encodeURIComponent(assignmentId)}`, {
      method: 'DELETE',
    });
  },
};
