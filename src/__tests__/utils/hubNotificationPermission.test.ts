import { describe, expect, it } from 'vitest';
import {
  nextHubNotificationState,
  shouldShowHubNotificationButton,
} from '../../utils/hubNotificationPermission';

describe('hub notification button', () => {
  it('stays hidden when Hub already has notifications on', () => {
    expect(
      shouldShowHubNotificationButton({
        hubSupported: true,
        hasAddress: true,
        permissionGranted: true,
      })
    ).toBe(false);
    expect(
      nextHubNotificationState({
        hasPermission: true,
        declined: true,
        allowPrompt: true,
      })
    ).toEqual({ granted: true, prompt: false });
  });

  it('shows only after Hub says notifications are off', () => {
    expect(
      shouldShowHubNotificationButton({
        hubSupported: true,
        hasAddress: true,
        permissionGranted: false,
      })
    ).toBe(true);
    expect(
      shouldShowHubNotificationButton({
        hubSupported: true,
        hasAddress: true,
        permissionGranted: null,
      })
    ).toBe(false);
  });

  it('prompts again only when they are still off and have not declined', () => {
    expect(
      nextHubNotificationState({
        hasPermission: false,
        declined: false,
        allowPrompt: true,
      })
    ).toEqual({ granted: false, prompt: true });
    expect(
      nextHubNotificationState({
        hasPermission: false,
        declined: true,
        allowPrompt: true,
      })
    ).toEqual({ granted: false, prompt: false });
  });
});
