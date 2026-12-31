export const MANAGE_OWNED_SUBSCRIPTIONS_PATH = '/groups?manage=owned';

export function isManageOwnedSubscriptionsSearch(search: string): boolean {
  return new URLSearchParams(search).get('manage') === 'owned';
}
