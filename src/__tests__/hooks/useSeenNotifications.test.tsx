import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import { act, render } from '@testing-library/react';
import { useMarkNotificationsPreviewed } from '../../hooks/useSeenNotifications';
import {
  notificationWasSeen,
  readSeenNotifications,
} from '../../utils/notificationTimestamp';

function Probe({
  name,
  items,
}: {
  name?: string;
  items: Array<{ id: string; timestamp: number }>;
}) {
  useMarkNotificationsPreviewed(name, items);
  return null;
}

describe('useMarkNotificationsPreviewed', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
  });

  it('remembers notifications that stayed on screen before the app closes', () => {
    render(
      <Probe name="alice" items={[{ id: 'reply-1', timestamp: 100 }]} />
    );

    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(
      notificationWasSeen(
        { id: 'reply-1', timestamp: 100, unread: true },
        readSeenNotifications('alice')
      )
    ).toBe(true);
  });

  it('remembers them when the page is hidden before the delay', () => {
    render(
      <Probe name="alice" items={[{ id: 'like-1', timestamp: 40 }]} />
    );

    act(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(
      notificationWasSeen(
        { id: 'like-1', timestamp: 40, unread: true },
        readSeenNotifications('alice')
      )
    ).toBe(true);
  });
});
