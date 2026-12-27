import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Ellipsis, Monitor, PenTool, Plus, Wind } from 'lucide-react';

interface ClassroomQuickDockProps {
  visible: boolean;
  classroomCalmMode: boolean;
  canBoardView: boolean;
  onAssign: () => void;
  onWhiteboard: () => void;
  onToggleCalm: () => void;
  onBoardView: () => void;
}

interface DockActionItem {
  id: string;
  label: string;
  ariaLabel?: string;
  icon: ReactNode;
  variant?: 'primary' | 'active';
  ariaPressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

const DOCK_COLLAPSED_KEY = 'ms_dock_collapsed';

export function ClassroomQuickDock({
  visible,
  classroomCalmMode,
  canBoardView,
  onAssign,
  onWhiteboard,
  onToggleCalm,
  onBoardView,
}: ClassroomQuickDockProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return globalThis.localStorage?.getItem(DOCK_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  if (!visible || typeof document === 'undefined') return null;

  function handleToggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      setHoveredId(null);
      try {
        globalThis.localStorage?.setItem(DOCK_COLLAPSED_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function handlePointerEnter(id: string, pointerType: string) {
    // Only reveal text labels when hovering with a mouse or Apple Pencil / stylus
    if (pointerType === 'mouse' || pointerType === 'pen') {
      setHoveredId(id);
    }
  }

  function handlePointerLeave(id: string) {
    setHoveredId((prev) => (prev === id ? null : prev));
  }

  const actions: DockActionItem[] = [
    {
      id: 'assign',
      label: 'Assign',
      icon: <Plus size={20} strokeWidth={2.4} aria-hidden="true" />,
      variant: 'primary',
      onClick: onAssign,
    },
    {
      id: 'whiteboard',
      label: 'Whiteboard',
      icon: <PenTool size={19} strokeWidth={2} aria-hidden="true" />,
      onClick: onWhiteboard,
    },
    {
      id: 'calm',
      label: classroomCalmMode ? 'Calm On' : 'Calm',
      ariaLabel: 'Classroom Calm',
      icon: <Wind size={19} strokeWidth={2} aria-hidden="true" />,
      variant: classroomCalmMode ? 'active' : undefined,
      ariaPressed: classroomCalmMode,
      onClick: onToggleCalm,
    },
    {
      id: 'board',
      label: 'Board View',
      icon: <Monitor size={19} strokeWidth={2} aria-hidden="true" />,
      disabled: !canBoardView,
      onClick: onBoardView,
    },
  ];

  const dockNode = (
    <div
      className={`ms-smartboard-dock-wrap pr-no-print ${
        collapsed ? 'ms-smartboard-dock-wrap--collapsed' : ''
      }`}
      data-collapsed={collapsed ? 'true' : 'false'}
      data-testid="classroom-quick-dock"
    >
      <nav
        className={`ms-smartboard-dock ${collapsed ? 'ms-smartboard-dock--collapsed' : ''}`}
        aria-label="Classroom quick actions"
      >
        {collapsed ? (
          <button
            type="button"
            className="ms-dock-orb-btn"
            aria-label="Expand quick actions dock"
            aria-expanded="false"
            title="Expand quick actions"
            onClick={handleToggleCollapsed}
          >
            <Ellipsis size={22} strokeWidth={2.2} aria-hidden="true" />
          </button>
        ) : (
          <>
            {actions.map((item) => {
              const expanded = hoveredId === item.id;
              const variantClass =
                item.variant === 'primary'
                  ? 'ms-dock-btn--primary'
                  : item.variant === 'active'
                    ? 'ms-dock-btn--active'
                    : '';
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`ms-dock-btn ${variantClass} ${
                    expanded ? 'ms-dock-btn--expanded' : ''
                  }`}
                  aria-label={item.ariaLabel ?? item.label}
                  aria-pressed={item.ariaPressed}
                  data-hover-expanded={expanded ? 'true' : 'false'}
                  disabled={item.disabled}
                  onClick={item.onClick}
                  onPointerEnter={(e) => handlePointerEnter(item.id, e.pointerType)}
                  onPointerLeave={() => handlePointerLeave(item.id)}
                >
                  <span className="ms-dock-btn-icon">{item.icon}</span>
                  <span className="ms-dock-btn-label" aria-hidden="true">
                    {item.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              className={`ms-dock-btn ms-dock-collapse-btn ${
                hoveredId === 'collapse' ? 'ms-dock-btn--expanded' : ''
              }`}
              aria-label="Collapse quick actions dock"
              aria-expanded="true"
              data-hover-expanded={hoveredId === 'collapse' ? 'true' : 'false'}
              onClick={handleToggleCollapsed}
              onPointerEnter={(e) => handlePointerEnter('collapse', e.pointerType)}
              onPointerLeave={() => handlePointerLeave('collapse')}
            >
              <span className="ms-dock-btn-icon">
                <ChevronDown size={19} strokeWidth={2.2} aria-hidden="true" />
              </span>
              <span className="ms-dock-btn-label" aria-hidden="true">
                Collapse
              </span>
            </button>
          </>
        )}
      </nav>
    </div>
  );

  return createPortal(dockNode, document.body);
}
