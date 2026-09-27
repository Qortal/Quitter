import { describe, expect, it } from 'vitest';
import { phoneNotificationBellAction } from '../../utils/notificationBell';

describe('phoneNotificationBellAction', () => {
  it('opens notifications when they are closed', () => {
    expect(phoneNotificationBellAction(false)).toBe('open');
  });

  it('closes notifications when they are already open', () => {
    expect(phoneNotificationBellAction(true)).toBe('close');
  });
});
