import type { ProgressionLevel } from './activity.model.js';
import type { DifficultyLevel } from './student.model.js';

export type AssignmentStatus = 'PENDING' | 'COMPLETED' | 'INCOMPLETE';

export interface Assignment {
  id: string;
  studentId: string;
  activityId: string;
  assignedByEducatorId: string;
  difficulty: DifficultyLevel;
  progressionLevel?: ProgressionLevel;
  /** Educator choice: play the how-to-play tutorial before the first question. */
  showTutorial?: boolean;
  status: AssignmentStatus;
  queueOrder: number;
  assignedAt: string;
  completedAt?: string;
}

export interface CreateAssignmentInput {
  studentId: string;
  activityId: string;
  difficulty: DifficultyLevel;
  progressionLevel?: ProgressionLevel;
  /** Defaults to true when omitted. */
  showTutorial?: boolean;
}
