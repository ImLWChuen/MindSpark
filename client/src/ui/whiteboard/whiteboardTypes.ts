import type { SensoryVisualTheme } from '@shared/models/index.js';

export type WhiteboardTool =
  'select' | 'pen' | 'highlighter' | 'eraser' | 'laser' | 'shape' | 'text' | 'sticky' | 'image';

export type WhiteboardShapeKind =
  | 'circle'
  | 'oval'
  | 'square'
  | 'rectangle'
  | 'triangle'
  | 'line'
  | 'arrow'
  | 'pentagon'
  | 'hexagon'
  | 'parallelogram';

export type WhiteboardTemplate =
  | 'blank'
  | 'lined'
  | 'dot-grid'
  | 'ten-frame'
  | 'graph-paper'
  | 'handwriting'
  | 'number-line'
  | 'music-staff'
  | 'five-frame';

export type BrushSizePreset = 'fine' | 'medium' | 'thick';

export type SelectSubMode = 'pointer' | 'lasso';

export type StickyNoteColorId = 'butter' | 'sky' | 'lavender' | 'mint' | 'rose';

/** [x, y, pressure] in world coordinates relative to the canvas */
export type StrokePoint = [number, number, number];

export interface WhiteboardStroke {
  id: string;
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string;
  size: number;
  opacity?: number;
  isPenInput: boolean;
  rotation?: number;
  zIndex?: number;
  tilts?: Array<[number, number]>;
  points: StrokePoint[];
}

export interface WhiteboardShapeObject {
  id: string;
  kind: 'shape';
  shapeKind: WhiteboardShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor?: string;
  strokeWidth: number;
  opacity: number;
  rotation: number;
  zIndex: number;
}

export interface WhiteboardTextObject {
  id: string;
  kind: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  color: string;
  fontSize: number;
  rotation: number;
  zIndex: number;
}

export interface WhiteboardStickyObject {
  id: string;
  kind: 'sticky';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  noteColor: StickyNoteColorId;
  rotation: number;
  zIndex: number;
}

export interface WhiteboardImageObject {
  id: string;
  kind: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
  alt: string;
  rotation: number;
  zIndex: number;
}

export type WhiteboardBoardObject =
  WhiteboardShapeObject | WhiteboardTextObject | WhiteboardStickyObject | WhiteboardImageObject;

export interface WhiteboardSceneSnapshot {
  strokes: WhiteboardStroke[];
  objects: WhiteboardBoardObject[];
}

export interface WhiteboardHistoryState {
  strokes: WhiteboardStroke[];
  objects: WhiteboardBoardObject[];
  redoStack: WhiteboardSceneSnapshot[];
  clearedSnapshot: WhiteboardStroke[] | null;
  clearedObjectsSnapshot?: WhiteboardBoardObject[] | null;
}

export interface WhiteboardDraft {
  version: 1 | 2;
  ownerAccountId: string;
  scopeKey: string;
  template: WhiteboardTemplate;
  strokes: WhiteboardStroke[];
  objects?: WhiteboardBoardObject[];
  updatedAt: string;
}

export interface InkSwatch {
  id: string;
  label: string;
  hex: string;
}

export interface PenPreset {
  id: string;
  label: string;
  tool: 'pen' | 'highlighter';
  color: string;
  sizePreset: BrushSizePreset;
  opacity: number;
}

export interface ElementBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SelectionRef {
  category: 'stroke' | 'object';
  id: string;
}

/**
 * 15 curated ink colours inspired by Microsoft Whiteboard, tuned for readability
 * and classroom projection without harsh glare.
 */
export const CALM_INK_SWATCHES: readonly InkSwatch[] = [
  { id: 'black', label: 'Black', hex: '#0F172A' },
  { id: 'white', label: 'White', hex: '#FFFFFF' },
  { id: 'blue', label: 'Blue', hex: '#2563EB' },
  { id: 'navy', label: 'Navy', hex: '#1E3A8A' },
  { id: 'cyan', label: 'Cyan', hex: '#06B6D4' },
  { id: 'teal', label: 'Teal', hex: '#0D9488' },
  { id: 'green', label: 'Green', hex: '#16A34A' },
  { id: 'yellow', label: 'Yellow', hex: '#EAB308' },
  { id: 'orange', label: 'Orange', hex: '#EA580C' },
  { id: 'red', label: 'Red', hex: '#DC2626' },
  { id: 'pink', label: 'Pink', hex: '#EC4899' },
  { id: 'purple', label: 'Purple', hex: '#7C3AED' },
  { id: 'brown', label: 'Brown', hex: '#854D0E' },
  { id: 'grey', label: 'Grey', hex: '#64748B' },
  { id: 'dark-green', label: 'Dark Green', hex: '#14532D' },
] as const;

export const HIGHLIGHTER_SWATCHES: readonly InkSwatch[] = [
  { id: 'hl-yellow', label: 'Sunlit Yellow', hex: '#FACC15' },
  { id: 'hl-cyan', label: 'Sky Cyan', hex: '#22D3EE' },
  { id: 'hl-pink', label: 'Soft Pink', hex: '#F472B6' },
  { id: 'hl-green', label: 'Mint Green', hex: '#4ADE80' },
  { id: 'hl-purple', label: 'Lavender Glow', hex: '#A78BFA' },
  { id: 'hl-orange', label: 'Warm Peach', hex: '#FB923C' },
  { id: 'hl-blue', label: 'Calm Blue', hex: '#60A5FA' },
] as const;

export const LASER_SWATCHES: readonly InkSwatch[] = [
  { id: 'laser-rose', label: 'Rose Red', hex: '#E11D48' },
  { id: 'laser-blue', label: 'MindSpark Blue', hex: '#2563EB' },
  { id: 'laser-purple', label: 'Royal Purple', hex: '#7C3AED' },
  { id: 'laser-teal', label: 'Calm Teal', hex: '#0D9488' },
] as const;

export const STICKY_NOTE_COLORS: Record<
  StickyNoteColorId,
  { label: string; bg: string; border: string; ink: string }
> = {
  butter: { label: 'Warm Yellow', bg: '#FEF3C7', border: '#F59E0B', ink: '#451A03' },
  sky: { label: 'Pale Blue', bg: '#DBEAFE', border: '#3B82F6', ink: '#1E3A8A' },
  lavender: { label: 'Lavender', bg: '#EDE9FE', border: '#8B5CF6', ink: '#4C1D95' },
  mint: { label: 'Soft Mint', bg: '#D1FAE5', border: '#10B981', ink: '#064E3B' },
  rose: { label: 'Blush Pink', bg: '#FCE7F3', border: '#EC4899', ink: '#831843' },
};

export const DEFAULT_PEN_PRESETS: readonly PenPreset[] = [
  {
    id: 'preset-fine-black',
    label: 'Fine Note',
    tool: 'pen',
    color: '#0F172A',
    sizePreset: 'fine',
    opacity: 1,
  },
  {
    id: 'preset-blue-teach',
    label: 'Blue Pen',
    tool: 'pen',
    color: '#2563EB',
    sizePreset: 'medium',
    opacity: 1,
  },
  {
    id: 'preset-purple-bold',
    label: 'Purple Bold',
    tool: 'pen',
    color: '#7C3AED',
    sizePreset: 'thick',
    opacity: 1,
  },
  {
    id: 'preset-yellow-hl',
    label: 'Highlighter',
    tool: 'highlighter',
    color: '#FACC15',
    sizePreset: 'medium',
    opacity: 0.34,
  },
] as const;

export const BRUSH_SIZE_CONFIG: Record<
  BrushSizePreset,
  { label: string; pen: number; highlighter: number; eraser: number; shape: number }
> = {
  fine: { label: 'Fine', pen: 3.5, highlighter: 18, eraser: 18, shape: 2.5 },
  medium: { label: 'Medium', pen: 7, highlighter: 28, eraser: 30, shape: 4 },
  thick: { label: 'Thick', pen: 13, highlighter: 42, eraser: 48, shape: 7 },
};

export const SHAPE_TOOL_OPTIONS: ReadonlyArray<{
  id: WhiteboardShapeKind;
  label: string;
}> = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'square', label: 'Square' },
  { id: 'circle', label: 'Circle' },
  { id: 'oval', label: 'Oval' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'pentagon', label: 'Pentagon' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'parallelogram', label: 'Parallelogram' },
] as const;

export const TEMPLATE_OPTIONS: ReadonlyArray<{
  id: WhiteboardTemplate;
  label: string;
  description: string;
}> = [
  { id: 'blank', label: 'Blank', description: 'Clean low-glare canvas' },
  { id: 'lined', label: 'Lined', description: 'Ruled lines with dashed midline' },
  { id: 'dot-grid', label: 'Dot Grid', description: 'Even dot spacing for diagrams' },
  { id: 'ten-frame', label: '10-Frame', description: 'Two 10-frame numeracy grids' },
  { id: 'five-frame', label: '5-Frame', description: 'Early counting 5-frame boxes' },
  { id: 'graph-paper', label: 'Graph Paper', description: 'Square math & geometry grid' },
  { id: 'handwriting', label: 'Handwriting', description: 'Wide sky-grass-ground guides' },
  { id: 'number-line', label: 'Number Line', description: 'Labeled 0 to 20 teaching line' },
  { id: 'music-staff', label: 'Music Staff', description: 'Five-line music notation rows' },
] as const;

export const WHITEBOARD_THEME_OPTIONS: ReadonlyArray<{
  id: SensoryVisualTheme;
  label: string;
  canvasBg: string;
  inkDefault: string;
  lineColor: string;
  midlineColor: string;
  accentLine: string;
}> = [
  {
    id: 'soft_cream',
    label: 'Soft Cream',
    canvasBg: '#FAFBFD',
    inkDefault: '#0F172A',
    lineColor: 'rgba(100, 116, 139, 0.36)',
    midlineColor: 'rgba(37, 99, 235, 0.28)',
    accentLine: 'rgba(124, 58, 237, 0.42)',
  },
  {
    id: 'dark_slate',
    label: 'Dark Slate',
    canvasBg: '#0F172A',
    inkDefault: '#F8FAFC',
    lineColor: 'rgba(148, 163, 184, 0.28)',
    midlineColor: 'rgba(96, 165, 250, 0.34)',
    accentLine: 'rgba(167, 139, 250, 0.45)',
  },
  {
    id: 'high_contrast',
    label: 'High Contrast',
    canvasBg: '#FFFFFF',
    inkDefault: '#0B1324',
    lineColor: 'rgba(30, 41, 59, 0.42)',
    midlineColor: 'rgba(0, 71, 179, 0.42)',
    accentLine: 'rgba(91, 33, 182, 0.48)',
  },
  {
    id: 'protanopia',
    label: 'Protanopia Safe',
    canvasBg: '#F8FAFE',
    inkDefault: '#13213C',
    lineColor: 'rgba(61, 77, 104, 0.34)',
    midlineColor: 'rgba(0, 87, 184, 0.32)',
    accentLine: 'rgba(196, 136, 0, 0.44)',
  },
  {
    id: 'deuteranopia',
    label: 'Deuteranopia Safe',
    canvasBg: '#F7FAFE',
    inkDefault: '#162033',
    lineColor: 'rgba(69, 83, 107, 0.34)',
    midlineColor: 'rgba(29, 78, 216, 0.32)',
    accentLine: 'rgba(184, 126, 0, 0.44)',
  },
  {
    id: 'tritanopia',
    label: 'Tritanopia Safe',
    canvasBg: '#FAF8FC',
    inkDefault: '#1C1917',
    lineColor: 'rgba(75, 70, 67, 0.34)',
    midlineColor: 'rgba(15, 118, 110, 0.34)',
    accentLine: 'rgba(157, 23, 77, 0.4)',
  },
] as const;

export function getWhiteboardThemeConfig(theme: SensoryVisualTheme) {
  return WHITEBOARD_THEME_OPTIONS.find((opt) => opt.id === theme) ?? WHITEBOARD_THEME_OPTIONS[0];
}
