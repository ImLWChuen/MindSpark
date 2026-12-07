/**
 * client/src/ui/educator_dashboard
 * Responsibility: Educator & Admin workspace shell, educator dashboard, and assignment flow.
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
