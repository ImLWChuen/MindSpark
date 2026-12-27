/**
 * client/src/ui/progress_reports
 * Responsibility: Student progress summary, cross-session comparison at identical
 * activity+difficulty, and educator observation note editor (UC-13, UC-14, UC-15).
 */
export const UI_PROGRESS_REPORTS_PACKAGE = 'ui.progress_reports';

export { ProgressReportsPanel } from './ProgressReportsPanel.js';
export { AccuracyChart, type AccuracyPoint } from './AccuracyChart.js';
export { composeNoteText } from './ObservationDialog.js';
export { GoalDialog } from './GoalDialog.js';
