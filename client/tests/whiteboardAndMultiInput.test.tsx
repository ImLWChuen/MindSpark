import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type Student } from '@shared/models/index.js';
import { App } from '../src/App.js';
import { tokenStorage } from '../src/infra/authentication/index.js';
import type { DashboardSummaryResponse } from '../src/shared/types/dashboard.types.js';
import { SwipeableRow, ToastProvider } from '../src/ui/motion/index.js';
import { ClassroomQuickDock } from '../src/ui/educator_dashboard/ClassroomQuickDock.js';
import { LearnerQuickEntryModal } from '../src/ui/learning_player/LearnerQuickEntryModal.js';
import {
  buildWhiteboardDraftKey,
  clearBoard,
  clearWhiteboardDraft,
  createHistoryState,
  formatWhiteboardFilename,
  loadWhiteboardDraft,
  MAX_PERSISTED_STROKES,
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
  {
    id: 'stu-t',
    displayName: 'Farah Teen',
    ageGroup: '13-17',
    developmentalTier: 'TEEN',
    avatarColor: '#6D28D9',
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
      window.localStorage.removeItem('ms_dock_collapsed');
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

    for (const tpl of [
      'blank',
      'lined',
      'dot-grid',
      'ten-frame',
      'five-frame',
      'graph-paper',
      'handwriting',
      'number-line',
      'music-staff',
    ] as const) {
      expect(() => renderTemplateBackground(mockCtx, 960, 540, tpl)).not.toThrow();
    }
    expect(calls.filter((c) => c === 'strokeRect').length).toBeGreaterThanOrEqual(2);

    const filename = formatWhiteboardFilename(new Date(2026, 11, 27, 14, 5));
    expect(filename).toBe('mindspark-whiteboard-2026-12-27-1405.png');
  });

  it('retains complete live history beyond MAX_PERSISTED_STROKES and isolates drafts by owner and scope', () => {
    let state = createHistoryState();
    for (let i = 0; i < MAX_PERSISTED_STROKES + 5; i += 1) {
      state = pushStroke(state, makeStroke(`s-${i}`));
    }
    // Live board never drops stroke #0
    expect(state.strokes).toHaveLength(MAX_PERSISTED_STROKES + 5);
    expect(state.strokes[0].id).toBe('s-0');

    // Draft persistence caps serialized strokes and isolates by ownerAccountId + scopeKey
    saveWhiteboardDraft(state.strokes, 'ten-frame', 'edu-1', 'educator');
    saveWhiteboardDraft([makeStroke('learner-1')], 'lined', 'edu-1', 'learner:stu-k:act-1');

    const eduDraft = loadWhiteboardDraft('edu-1', 'educator');
    expect(eduDraft?.template).toBe('ten-frame');
    expect(eduDraft?.strokes).toHaveLength(MAX_PERSISTED_STROKES);

    // Different account or different scope cannot inherit another draft
    expect(loadWhiteboardDraft('edu-2', 'educator')).toBeNull();
    const learnerDraft = loadWhiteboardDraft('edu-1', 'learner:stu-k:act-1');
    expect(learnerDraft?.strokes.map((s) => s.id)).toEqual(['learner-1']);

    clearWhiteboardDraft('edu-1', 'educator');
    expect(loadWhiteboardDraft('edu-1', 'educator')).toBeNull();
    expect(loadWhiteboardDraft('edu-1', 'learner:stu-k:act-1')).not.toBeNull();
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

    fireEvent.click(screen.getByRole('button', { name: /Background:/i }));
    const tenFrameBtn = screen.getByRole('button', { name: '10-Frame' });
    fireEvent.click(tenFrameBtn);
    fireEvent.click(screen.getByRole('button', { name: /Background:/i }));
    expect(screen.getByRole('button', { name: '10-Frame' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('LearnerQuickEntryModal switches tiers dynamically and keeps learner selection visible for Teen learners', () => {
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

    // Switch to Primary learner Mel Ling -> 4-digit PIN pad
    fireEvent.click(screen.getByRole('button', { name: /Mel Ling/i }));
    expect(dialog.getAttribute('data-dev-tier')).toBe('PRIMARY');
    expect(screen.getByRole('button', { name: '4' })).toBeTruthy();

    // Switch to Teen learner Farah Teen -> username/PIN form, learner list STILL visible so user can switch back
    fireEvent.click(screen.getByRole('button', { name: /Farah Teen/i }));
    expect(dialog.getAttribute('data-dev-tier')).toBe('TEEN');
    expect(screen.getByLabelText('Learner Username')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Aiman/i }));
    expect(dialog.getAttribute('data-dev-tier')).toBe('KINDERGARTEN');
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
      // Primary row button opting into data-swipe-surface="true" (e.g. Notification item) still swipes with touch
      const { unmount } = render(
        <SwipeableRow
          triggerThreshold={80}
          actions={[{ id: 'read', label: 'Read', tone: 'primary', onTrigger }]}
        >
          <button type="button" data-swipe-surface="true">
            Notification body
          </button>
        </SwipeableRow>,
      );
      const surfaceBtn = screen.getByRole('button', { name: 'Notification body' });
      fireEvent.pointerDown(surfaceBtn, {
        clientX: 200,
        clientY: 10,
        pointerType: 'touch',
        pointerId: 3,
      });
      fireEvent.pointerMove(surfaceBtn, {
        clientX: 40,
        clientY: 10,
        pointerType: 'touch',
        pointerId: 3,
      });
      fireEvent.pointerUp(surfaceBtn, {
        clientX: 40,
        clientY: 10,
        pointerType: 'touch',
        pointerId: 3,
      });
      expect(onTrigger).toHaveBeenCalledTimes(1);
      unmount();
    } finally {
      Object.defineProperty(window, 'PointerEvent', {
        configurable: true,
        value: origPointerEvent,
      });
    }
  });

  it('cycles Smartboard scale, opens Keyboard Shortcuts modal, and clears Whiteboard drafts on Sign Out', async () => {
    tokenStorage.setSession('tok', 'ref', EDUCATOR_USER);
    const eduDraftKey = buildWhiteboardDraftKey(EDUCATOR_USER.id, 'educator');
    const otherAcctDraftKey = buildWhiteboardDraftKey('other-edu', 'educator');
    window.sessionStorage.setItem(
      eduDraftKey,
      JSON.stringify({
        version: 1,
        ownerAccountId: EDUCATOR_USER.id,
        scopeKey: 'educator',
        template: 'lined',
        strokes: [makeStroke('s1')],
        updatedAt: '',
      }),
    );
    window.sessionStorage.setItem(
      otherAcctDraftKey,
      JSON.stringify({
        version: 1,
        ownerAccountId: 'other-edu',
        scopeKey: 'educator',
        template: 'blank',
        strokes: [makeStroke('other')],
        updatedAt: '',
      }),
    );
    window.sessionStorage.setItem(WHITEBOARD_DRAFT_STORAGE_KEY, 'legacy');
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

    // Foreign account draft and legacy draft were cleaned on session start
    expect(window.sessionStorage.getItem(otherAcctDraftKey)).toBeNull();
    expect(window.sessionStorage.getItem(WHITEBOARD_DRAFT_STORAGE_KEY)).toBeNull();
    expect(window.sessionStorage.getItem(eduDraftKey)).not.toBeNull();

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

    expect(window.sessionStorage.getItem(eduDraftKey)).toBeNull();
    expect(window.sessionStorage.getItem('ms_dashboard_done_edu-1')).toBeNull();
  });

  it('ClassroomQuickDock portals to body, collapses to icon trigger, and expands labels only on mouse/pen hover', () => {
    class FakePointerEvent extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? 'mouse';
      }
    }
    const origPointerEvent = window.PointerEvent;
    Object.defineProperty(window, 'PointerEvent', {
      configurable: true,
      value: FakePointerEvent,
    });

    try {
      const { container } = render(
        <ClassroomQuickDock
          visible={true}
          smartboardMode={true}
          boardScale="100"
          classroomCalmMode={false}
          canQuickNote={true}
          canQuickEntry={true}
          canBoardView={true}
          onAssign={vi.fn()}
          onQuickNote={vi.fn()}
          onWhiteboard={vi.fn()}
          onQuickEntry={vi.fn()}
          onToggleCalm={vi.fn()}
          onCycleBoardScale={vi.fn()}
          onBoardView={vi.fn()}
        />,
      );

      // Portaled directly under document.body (not trapped inside container)
      expect(container.querySelector('[data-testid="classroom-quick-dock"]')).toBeNull();
      const dockWrap = screen.getByTestId('classroom-quick-dock');
      expect(dockWrap.parentElement).toBe(document.body);
      expect(dockWrap.getAttribute('data-collapsed')).toBe('false');

      const whiteboardBtn = screen.getByRole('button', { name: 'Whiteboard' });
      const assignBtn = screen.getByRole('button', { name: 'Assign' });
      expect(whiteboardBtn.getAttribute('data-hover-expanded')).toBe('false');
      expect(assignBtn.getAttribute('data-hover-expanded')).toBe('false');

      // Touch hover must NOT reveal text
      fireEvent.pointerEnter(whiteboardBtn, { pointerType: 'touch' });
      expect(whiteboardBtn.getAttribute('data-hover-expanded')).toBe('false');

      // Apple Pencil / pen hover extends ONLY the hovered button individually
      fireEvent.pointerEnter(whiteboardBtn, { pointerType: 'pen' });
      expect(whiteboardBtn.getAttribute('data-hover-expanded')).toBe('true');
      expect(assignBtn.getAttribute('data-hover-expanded')).toBe('false');
      fireEvent.pointerLeave(whiteboardBtn, { pointerType: 'pen' });
      expect(whiteboardBtn.getAttribute('data-hover-expanded')).toBe('false');

      // Mouse hover extends ONLY that button
      fireEvent.pointerEnter(assignBtn, { pointerType: 'mouse' });
      expect(assignBtn.getAttribute('data-hover-expanded')).toBe('true');
      expect(whiteboardBtn.getAttribute('data-hover-expanded')).toBe('false');

      // Collapse moves dock to bottom-right 3-dot circle orb
      fireEvent.click(screen.getByRole('button', { name: 'Collapse quick actions dock' }));
      expect(dockWrap.getAttribute('data-collapsed')).toBe('true');
      expect(dockWrap.className).toContain('ms-smartboard-dock-wrap--collapsed');
      expect(screen.queryByRole('button', { name: 'Whiteboard' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Expand quick actions dock' })).toBeTruthy();

      // Expand restores action icons
      fireEvent.click(screen.getByRole('button', { name: 'Expand quick actions dock' }));
      expect(dockWrap.getAttribute('data-collapsed')).toBe('false');
      expect(screen.getByRole('button', { name: 'Whiteboard' })).toBeTruthy();
    } finally {
      Object.defineProperty(window, 'PointerEvent', {
        configurable: true,
        value: origPointerEvent,
      });
    }
  });
});
