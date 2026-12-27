export { WhiteboardView } from './WhiteboardView.js';
export {
  buildWhiteboardDraftKey,
  clearWhiteboardDraft,
  formatWhiteboardFilename,
  loadWhiteboardDraft,
  normalizePointerPressure,
  saveWhiteboardDraft,
  shouldAcceptStrokePointer,
  WHITEBOARD_DRAFT_STORAGE_PREFIX,
} from './whiteboardEngine.js';
export type {
  BrushSizePreset,
  StrokePoint,
  WhiteboardDraft,
  WhiteboardHistoryState,
  WhiteboardStroke,
  WhiteboardTemplate,
  WhiteboardTool,
} from './whiteboardTypes.js';
