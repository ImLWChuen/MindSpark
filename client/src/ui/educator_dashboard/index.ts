/**
 * client/src/ui/educator_dashboard
 * Responsibility: Educator & Admin workspace shell, educator dashboard, live classroom monitor,
 * curriculum/behavioral analytics views, classroom operations, and assignment flow.
 */
export const UI_EDUCATOR_DASHBOARD_PACKAGE = 'ui.educator_dashboard';
export {
  EducatorShell,
  type LaunchLearningSessionPayload,
  type WorkspaceTab,
} from './EducatorShell.js';
export { EducatorDashboard } from './EducatorDashboard.js';
export { EducatorSettingsPanel } from './EducatorSettingsPanel.js';
export { AssignActivityModal } from './AssignActivityModal.js';
export { ActivitiesCatalogPanel } from './ActivitiesCatalogPanel.js';
export { LiveClassroomMonitor } from './LiveClassroomMonitor.js';
export { CurriculumAnalyticsView } from './CurriculumAnalyticsView.js';
export { BehavioralTelemetryView } from './BehavioralTelemetryView.js';
export { EducatorOperationsPanel } from './EducatorOperationsPanel.js';
