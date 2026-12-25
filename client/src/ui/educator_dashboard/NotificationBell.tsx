import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppNotification } from '@shared/types/notification.types.js';
import { notificationService } from '@service/notification_service/index.js';

interface NotificationBellProps {
  unreadCount: number;
  onUnreadCountChange: (count: number) => void;
  onNavigateNotification: (notification: AppNotification) => void;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function NotificationBell({
  unreadCount,
  onUnreadCountChange,
  onNavigateNotification,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const loadGenRef = useRef(0);

  const loadNotifications = useCallback(
    async (filterUnread: boolean, cursor?: string) => {
      const gen = ++loadGenRef.current;
      const isAppend = Boolean(cursor);
      if (isAppend) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setError(null);
      try {
        const res = await notificationService.list({
          unreadOnly: filterUnread,
          limit: 20,
          cursor,
        });
        if (gen !== loadGenRef.current) return;
        setItems((prev) => {
          if (!isAppend) return res.notifications;
          const seen = new Set(prev.map((n) => n.id));
          return [...prev, ...res.notifications.filter((n) => !seen.has(n.id))];
        });
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
        onUnreadCountChange(res.unreadCount);
      } catch (err) {
        if (gen !== loadGenRef.current) return;
        setError(err instanceof Error ? err.message : 'Unable to load notifications.');
      } finally {
        if (gen === loadGenRef.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [onUnreadCountChange],
  );

  useEffect(() => {
    if (!open) {
      loadGenRef.current += 1;
      setIsLoading(false);
      setIsLoadingMore(false);
      return;
    }
    void loadNotifications(unreadOnly);
  }, [open, unreadOnly, loadNotifications]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function handlePointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  async function handleSelectItem(item: AppNotification) {
    if (!item.readAt) {
      try {
        const res = await notificationService.markRead(item.id);
        loadGenRef.current += 1;
        setIsLoading(false);
        setIsLoadingMore(false);
        onUnreadCountChange(res.unreadCount);
        setItems((prev) =>
          unreadOnly
            ? prev.filter((n) => n.id !== item.id)
            : prev.map((n) => (n.id === item.id ? res.notification : n)),
        );
      } catch {
        // Still allow smooth navigation even if mark-read fails transiently
      }
    }
    setOpen(false);
    onNavigateNotification(item);
  }

  async function handleMarkReadOnly(item: AppNotification) {
    if (item.readAt) return;
    try {
      const res = await notificationService.markRead(item.id);
      loadGenRef.current += 1;
      setIsLoading(false);
      setIsLoadingMore(false);
      onUnreadCountChange(res.unreadCount);
      setItems((prev) =>
        unreadOnly
          ? prev.filter((n) => n.id !== item.id)
          : prev.map((n) => (n.id === item.id ? res.notification : n)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update notification.');
    }
  }

  async function handleMarkAllRead() {
    if (isMarkingAll || unreadCount === 0) return;
    setIsMarkingAll(true);
    try {
      await notificationService.markAllRead();
      loadGenRef.current += 1;
      setIsLoading(false);
      setIsLoadingMore(false);
      onUnreadCountChange(0);
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        unreadOnly ? [] : prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })),
      );
      if (unreadOnly) {
        setHasMore(false);
        setNextCursor(undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark notifications read.');
    } finally {
      setIsMarkingAll(false);
    }
  }

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div className="ms-notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className="ms-notif-trigger"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications (no unread items)'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="ms-notif-badge" aria-hidden="true">
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <div className="ms-notif-dropdown" role="dialog" aria-label="Notifications">
          <div className="ms-notif-header">
            <h2 className="ms-notif-title">Notifications</h2>
            <div className="ms-notif-header-actions">
              <button
                type="button"
                className={`ms-notif-filter-btn ${!unreadOnly ? 'ms-notif-filter-btn--on' : ''}`}
                aria-pressed={!unreadOnly}
                onClick={() => setUnreadOnly(false)}
              >
                All
              </button>
              <button
                type="button"
                className={`ms-notif-filter-btn ${unreadOnly ? 'ms-notif-filter-btn--on' : ''}`}
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly(true)}
              >
                Unread
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="ms-link-btn ms-notif-mark-all"
                  disabled={isMarkingAll}
                  onClick={() => void handleMarkAllRead()}
                >
                  Mark all read
                </button>
              )}
            </div>
          </div>

          <div className="ms-notif-body">
            {isLoading && (
              <p className="ms-notif-empty" role="status">
                Loading notifications…
              </p>
            )}

            {!isLoading && error && (
              <div className="ms-notif-error" role="alert">
                <span>{error}</span>
                <button
                  type="button"
                  className="ms-link-btn"
                  onClick={() => void loadNotifications(unreadOnly)}
                >
                  Retry
                </button>
              </div>
            )}

            {!isLoading && !error && items.length === 0 && (
              <p className="ms-notif-empty" role="status">
                {unreadOnly ? 'No unread notifications.' : "You're all caught up."}
              </p>
            )}

            {!isLoading && !error && items.length > 0 && (
              <>
                <ul className="ms-notif-list">
                  {items.map((item) => {
                    const isUnread = !item.readAt;
                    return (
                      <li
                        key={item.id}
                        className={`ms-notif-item ${isUnread ? 'ms-notif-item--unread' : ''}`}
                      >
                        <button
                          type="button"
                          className="ms-notif-item-main"
                          onClick={() => void handleSelectItem(item)}
                        >
                          <div className="ms-notif-item-top">
                            <span className="ms-notif-item-title">{item.title}</span>
                            <span className="ms-notif-item-time">
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="ms-notif-item-body">{item.body}</p>
                        </button>
                        {isUnread && (
                          <button
                            type="button"
                            className="ms-notif-read-dot"
                            aria-label={`Mark "${item.title}" as read`}
                            title="Mark as read"
                            onClick={() => void handleMarkReadOnly(item)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
                {hasMore && nextCursor && (
                  <div className="ms-notif-footer">
                    <button
                      type="button"
                      className="btn ms-notif-load-more"
                      disabled={isLoadingMore}
                      onClick={() => void loadNotifications(unreadOnly, nextCursor)}
                    >
                      {isLoadingMore ? 'Loading more…' : 'Load more'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
