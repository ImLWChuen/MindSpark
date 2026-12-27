export type WhiteboardTool = 'pen' | 'highlighter' | 'eraser' | 'laser';

export type WhiteboardTemplate = 'blank' | 'lined' | 'dot-grid' | 'ten-frame';

export type BrushSizePreset = 'fine' | 'medium' | 'thick';

/** [x, y, pressure] in CSS pixel coordinates relative to the canvas */
export type StrokePoint = [number, number, number];

export interface WhiteboardStroke {
  id: string;
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string;
  size: number;
  isPenInput: boolean;
  points: StrokePoint[];
}

export interface WhiteboardHistoryState {
  strokes: WhiteboardStroke[];
  redoStack: WhiteboardStroke[][];
  clearedSnapshot: WhiteboardStroke[] | null;
}

export interface WhiteboardDraft {
  version: 1;
  ownerAccountId: string;
  scopeKey: string;
  template: WhiteboardTemplate;
  strokes: WhiteboardStroke[];
  updatedAt: string;
}

export interface InkSwatch {
  id: string;
  label: string;
  hex: string;
}

export const CALM_INK_SWATCHES: readonly InkSwatch[] = [
  { id: 'slate', label: 'Slate Navy', hex: '#0F172A' },
  { id: 'blue', label: 'MindSpark Blue', hex: '#2563EB' },
  { id: 'teal', label: 'Calm Teal', hex: '#0D9488' },
  { id: 'amber', label: 'Warm Amber', hex: '#D97706' },
  { id: 'coral', label: 'Muted Rose', hex: '#D63B59' },
  { id: 'violet', label: 'Soft Violet', hex: '#6D28D9' },
  { id: 'ink', label: 'Deep Ink', hex: '#172033' },
] as const;

export const BRUSH_SIZE_CONFIG: Record<
  BrushSizePreset,
  { label: string; pen: number; highlighter: number; eraser: number }
> = {
  fine: { label: 'Fine', pen: 3.5, highlighter: 18, eraser: 18 },
  medium: { label: 'Medium', pen: 7, highlighter: 28, eraser: 30 },
  thick: { label: 'Thick', pen: 13, highlighter: 42, eraser: 48 },
};

export const TEMPLATE_OPTIONS: ReadonlyArray<{
  id: WhiteboardTemplate;
  label: string;
  description: string;
}> = [
  { id: 'blank', label: 'Blank', description: 'Low-glare soft paper' },
  { id: 'lined', label: 'Lined', description: 'Handwriting baseline & dashed midline' },
  { id: 'dot-grid', label: 'Dot Grid', description: 'Even spacing for counting & shapes' },
  { id: 'ten-frame', label: '10-Frame', description: 'Two 10-frame grids for numeracy demos' },
];
