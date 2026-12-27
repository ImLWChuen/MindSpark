import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Student } from '@shared/models/index.js';
import { App } from '../src/App.js';
import { tokenStorage } from '../src/infra/authentication/index.js';
import type { DashboardSummaryResponse } from '../src/shared/types/dashboard.types.js';
import { SwipeableRow, ToastProvider } from '../src/ui/motion/index.js';
import { LearnerQuickEntryModal } from '../src/ui/learning_player/LearnerQuickEntryModal.js';
import {
  clearBoard,
  clearWhiteboardDraft,
  createHistoryState,
  formatWhiteboardFilename,
  loadWhiteboardDraft,
  normalizePointerPressure,
  pushStroke,
  redoStroke,
  renderTemplateBackground,
  restoreClearedBoard,
  saveWhiteboardDraft,
  shouldAcceptStrokePointer,
  undoStroke,
  WHITEBOARD_DRAFT_STORAGE_KEY,
} from '../src/ui/whiteboard/whiteboardEngine.js';
import { WhiteboardView } from '../src/ui/whiteboard/WhiteboardView.js';
import type { WhiteboardStroke } from '../src/ui/whiteboard/whiteboardTypes.js';

function makeStroke(id: string): WhiteboardStroke {
  return {
    id,
    tool: 'pen',
    color: '#2563EB',
    size: 7,
    isPenInput: false,
    points: [
      [10, 10, 0.5],
      [40, 25, 0.5],
      [80, 40, 0.5],
    ],
  };
}

const EDUCATOR_USER = {
  id: 'edu-1',
  username: 'cikgu_loh',
  email: 'loh@ppdk.usm.my',
  fullName: 'Loh Wei Chuen',
  role: 'EDUCATOR' as const,
  approvalStatus: 'APPROVED' as const,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const MIXED_STUDENTS: Student[] = [
  {
    id: 'stu-k',
    displayName: 'Aiman',
    ageGroup: '4-6',
    developmentalTier: 'KINDERGARTEN',
    avatarColor: '#2563EB',
    isActive: true,
    assignedEducators: ['edu-1'],
    preferences: { ...DEFAULT_PREFERENCES },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'stu-p',
    displayName: 'Mel Ling',
    ageGroup: '7-9',
    developmentalTier: 'PRIMARY',
    avatarColor: '#0D9488',
    isActive: true,
    assignedEducators: ['edu-1'],
    preferences: { ...DEFAULT_PREFERENCES },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

function makeDashboard(): DashboardSummaryResponse {
  return {
    students: MIXED_STUDENTS,
    activities: [
      {
        id: 'act-1',
        code: 'NUM-01',
        title: 'Counting Objects',
        description: 'Count familiar objects.',
        type: 'NUMERACY',
        supportedDifficulties: ['EASY'],
        estimatedMinutes: 5,
        questionsByDifficulty: { EASY: [], MEDIUM: [], HARD: [] },
        isActive: true,
      },
    ],
    weeklySummary: {
      completedActivitiesCount: 1,
      activeLearnersCount: 2,
      periodStart: '2026-12-21',
      periodEnd: '2026-12-27',
    },
    dailySessions: {
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      totalCompleted: 1,
      days: [
        { date: '2026-12-21', dayLabel: 'Mon', fullDateLabel: '21 Dec', completedCount: 1 },
        { date: '2026-12-22', dayLabel: 'Tue', fullDateLabel: '22 Dec', completedCount: 0 },
        { date: '2026-12-23', dayLabel: 'Wed', fullDateLabel: '23 Dec', completedCount: 0 },
        { date: '2026-12-24', dayLabel: 'Thu', fullDateLabel: '24 Dec', completedCount: 0 },
        { date: '2026-12-25', dayLabel: 'Fri', fullDateLabel: '25 Dec', completedCount: 0 },
        { date: '2026-12-26', dayLabel: 'Sat', fullDateLabel: '26 Dec', completedCount: 0 },
        { date: '2026-12-27', dayLabel: 'Sun', fullDateLabel: '27 Dec', completedCount: 0 },
      ],
    },
    recentActivity: [],
    assignments: [],
  };
}

describe('Whiteboard Engine & Multi-Input Reliability', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    if (typeof window.localStorage?.removeItem === 'function') {
      window.localStorage.removeItem('ms_board_scale');
      window.localStorage.removeItem('ms_smartboard_mode');
      window.localStorage.removeItem('ms_classroom_calm_mode');
      window.localStorage.removeItem('ms_wb_ipad_tip_dismissed');
    }
    tokenStorage.clear();
  });

  it('manages undo, redo, clear, and restore history stack deterministically', () => {
    let state = createHistoryState();
    state = pushStroke(state, makeStroke('s1'));
    state = pushStroke(state, makeStroke('s2'));
    expect(state.strokes.map((s) => s.id)).toEqual(['s1', 's2']);

    state = undoStroke(state);
    expect(state.strokes.map((s) => s.id)).toEqual(['s1']);
    expect(state.redoStack).toHaveLength(1);

    state = redoStroke(state);
    expect(state.strokes.map((s) => s.id)).toEqual(['s1', 's2']);

    state = clearBoard(state);
    expect(state.strokes).toHaveLength(0);
    expect(state.clearedSnapshot).toHaveLength(2);

    state = restoreClearedBoard(state);
    expect(state.strokes.map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('normalizes pressure for pen vs mouse/touch and applies palm rejection filter', () => {
    expect(normalizePointerPressure(0.72, 'pen')).toBeCloseTo(0.72);
    expect(normalizePointerPressure(0.01, 'pen')).toBe(0.08);
    expect(normalizePointerPressure(0, 'pen')).toBe(0.5);
    expect(normalizePointerPressure(0.95, 'mouse')).toBe(0.5);
    expect(normalizePointerPressure(0.95, 'touch')).toBe(0.5);

    expect(shouldAcceptStrokePointer('pen', true)).toBe(true);
    expect(shouldAcceptStrokePointer('mouse', true)).toBe(true);
    expect(shouldAcceptStrokePointer('touch', true)).toBe(false);
    expect(shouldAcceptStrokePointer('touch', false)).toBe(true);
  });

  it('renders all 4 educational background templates without throwing and formats PNG filenames', () => {
    const calls: string[] = [];
    const mockCtx = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      fillRect: () => calls.push('fillRect'),
      strokeRect: () => calls.push('strokeRect'),
      beginPath: () => calls.push('beginPath'),
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      stroke: () => calls.push('stroke'),
      fill: () => calls.push('fill'),
      setLineDash: () => {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
    } as unknown as CanvasRenderingContext2D;

    for (const tpl of ['blank', 'lined', 'dot-grid', 'ten-frame'] as const) {
      expect(() => renderTemplateBackground(mockCtx, 960, 540, tpl)).not.toThrow();
    }
    expect(calls.filter((c) => c === 'strokeRect').length).toBeGreaterThanOrEqual(2);

    const filename = formatWhiteboardFilename(new Date(2026, 11, 27, 14, 5));
    expect(filename).toBe('mindspark-whiteboard-2026-12-27-1405.png');
  });

  it('persists and clears local whiteboard drafts in sessionStorage', () => {
    saveWhiteboardDraft([makeStroke('draft-1')], 'ten-frame');
    const loaded = loadWhiteboardDraft();
    expect(loaded?.template).toBe('ten-frame');
    expect(loaded?.strokes).toHaveLength(1);

    clearWhiteboardDraft();
    expect(loadWhiteboardDraft()).toBeNull();
  });

  it('renders WhiteboardView tools, templates, palm-rejection toggle, and keyboard shortcuts', () => {
    render(
      <ToastProvider>
        <WhiteboardView />
      </ToastProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Classroom Whiteboard' })).toBeTruthy();
    const penBtn = screen.getByRole('button', { name: 'Pen tool (P)' });
    const highlightBtn = screen.getByRole('button', { name: 'Highlighter tool (H)' });
    const eraserBtn = screen.getByRole('button', { name: 'Eraser tool (E)' });
    const laserBtn = screen.getByRole('button', { name: 'Laser pointer (L)' });
    expect(penBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.keyDown(window, { key: 'h' });
    expect(highlightBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.keyDown(window, { key: 'e' });
    expect(eraserBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.keyDown(window, { key: 'l' });
    expect(laserBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.keyDown(window, { key: 'p' });
    expect(penBtn.getAttribute('aria-pressed')).toBe('true');

    const penOnlyToggle = screen.getByRole('button', { name: /Touch \+ Pen/i });
    fireEvent.click(penOnlyToggle);
    expect(screen.getByRole('button', { name: /Pen-Only/i }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    const tenFrameBtn = screen.getByRole('button', { name: '10-Frame' });
    fireEvent.click(tenFrameBtn);
    expect(tenFrameBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('LearnerQuickEntryModal switches authentication UI dynamically when changing learner tier', () => {
    render(
      <LearnerQuickEntryModal
        tier="KINDERGARTEN"
        students={MIXED_STUDENTS}
        onVerified={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('data-dev-tier')).toBe('KINDERGARTEN');
    expect(screen.getByText(/Tap 2–3 pictures/i)).toBeTruthy();

    // Switch to Primary learner Mel Ling -> must dynamically switch to 4-digit PIN pad
    fireEvent.click(screen.getByRole('button', { name: /Mel Ling/i }));
    expect(dialog.getAttribute('data-dev-tier')).toBe('PRIMARY');
    expect(screen.getByRole('button', { name: '4' })).toBeTruthy();
  });

  it('SwipeableRow ignores stylus pen input and direct clicks on inner buttons', () => {
    class FakePointerEvent extends MouseEvent {
      pointerId: number;
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? 'mouse';
      }
    }
    const origPointerEvent = window.PointerEvent;
    Object.defineProperty(window, 'PointerEvent', {
      configurable: true,
      value: FakePointerEvent,
    });
    try {
      const onTrigger = vi.fn();
      render(
        <SwipeableRow
          triggerThreshold={80}
          actions={[{ id: 'done', label: 'Done', tone: 'primary', onTrigger }]}
        >
          <div>
            <button type="button">Start</button>
          </div>
        </SwipeableRow>,
      );

      // Drag starting directly on inner button must not trigger swipe
      const innerBtn = screen.getByRole('button', { name: 'Start' });
      fireEvent.pointerDown(innerBtn, { clientX: 200, clientY: 10, button: 0, pointerId: 1 });
      fireEvent.pointerMove(innerBtn, { clientX: 40, clientY: 10, pointerId: 1 });
      fireEvent.pointerUp(innerBtn, { clientX: 40, clientY: 10, pointerId: 1 });
      expect(onTrigger).not.toHaveBeenCalled();

      // Stylus / pen drag on row content must not hijack as swipe
      const content = innerBtn.closest('.ms-swipe-content')!;
      fireEvent.pointerDown(content, {
        clientX: 200,
        clientY: 10,
        pointerType: 'pen',
        pointerId: 2,
      });
      fireEvent.pointerMove(content, {
        clientX: 40,
        clientY: 10,
        pointerType: 'pen',
        pointerId: 2,
      });
      fireEvent.pointerUp(content, { clientX: 40, clientY: 10, pointerType: 'pen', pointerId: 2 });
      expect(onTrigger).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'PointerEvent', {
        configurable: true,
        value: origPointerEvent,
      });
    }
  });

  it('cycles Smartboard scale, opens Keyboard Shortcuts modal, and clears Whiteboard drafts on Sign Out', async () => {
    tokenStorage.setSession('tok', 'ref', EDUCATOR_USER);
    window.sessionStorage.setItem(
      WHITEBOARD_DRAFT_STORAGE_KEY,
      JSON.stringify({ version: 1, template: 'lined', strokes: [makeStroke('s1')], updatedAt: '' }),
    );
    window.sessionStorage.setItem('ms_dashboard_done_edu-1', JSON.stringify(['asg-1']));

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(makeDashboard()), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ unreadCount: 0 }), { status: 200 }));
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('1 activity completed this week')).toBeTruthy();
    });

    // Cycle Smartboard scale: 100% -> 115% -> 125% -> 100%
    const smartboardBtn = screen.getByRole('button', { name: /Smartboard/i });
    fireEvent.click(smartboardBtn);
    expect(screen.getByRole('button', { name: /Board 115%/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Board 115%/i }));
    expect(screen.getByRole('button', { name: /Large 125%/i })).toBeTruthy();

    // Open Keyboard Shortcuts modal via '?' key
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: 'Keyboard shortcuts' })).toBeNull();

    // Sign out clears shared-device Whiteboard draft & dashboard done check-offs
    fireEvent.click(screen.getByRole('button', { name: /Account menu for Loh Wei Chuen/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));

    expect(window.sessionStorage.getItem(WHITEBOARD_DRAFT_STORAGE_KEY)).toBeNull();
    expect(window.sessionStorage.getItem('ms_dashboard_done_edu-1')).toBeNull();
  });
});
