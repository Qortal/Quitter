/** Whether the Discover card should ask the user to turn Hub notifications on. */
export function shouldShowHubNotificationButton(input: {
  hubSupported: boolean;
  hasAddress: boolean;
  /** null until Hub has been asked. true means they are already on. */
  permissionGranted: boolean | null;
}): boolean {
  return (
    input.hubSupported &&
    input.hasAddress &&
    input.permissionGranted === false
  );
}

/**
 * Hub is the source of truth. A stored decline must not hide an already
 * granted permission, and it must not prompt again. Turning notifications
 * back on in Hub settings makes hasPermission true and hides the button.
 */
export function nextHubNotificationState(input: {
  hasPermission: boolean | null;
  declined: boolean;
  allowPrompt: boolean;
}): { granted: boolean | null; prompt: boolean } {
  if (input.hasPermission === true) {
    return { granted: true, prompt: false };
  }
  return {
    granted: input.hasPermission === false ? false : null,
    prompt: input.allowPrompt && !input.declined,
  };
}
