/** Phone layout, matching the bottom navigation. */
export function isPhoneWidth(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 1000px)').matches
  );
}

/**
 * The phone bell opens notifications at the top.
 * A second tap, while that page is open, closes it.
 */
export function phoneNotificationBellAction(
  notificationsOpen: boolean
): 'close' | 'open' {
  return notificationsOpen ? 'close' : 'open';
}
