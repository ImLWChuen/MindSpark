/**
 * client/src/ui/progress_reports
 * Responsibility: Unified deterministic Student Progress Report, threshold configuration,
 * like-for-like activity comparison, and categorised educator observations.
 */
export const UI_PROGRESS_REPORTS_PACKAGE = 'ui.progress_reports';

export { ProgressReportsPanel } from './ProgressReportsPanel.js';
export { LearnerReport } from './LearnerReport.js';
export { ThresholdsDialog } from './ThresholdsDialog.js';
export { ObservationDialog, composeNoteText } from './ObservationDialog.js';
export { ComparisonDialog } from './ComparisonDialog.js';
export { DeviceSyncPanel } from './DeviceSyncPanel.js';
export { AccuracyChart, type AccuracyPoint } from './AccuracyChart.js';
