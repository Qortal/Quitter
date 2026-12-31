/**
 * The names an address owns, from one request however many places ask.
 * At startup the panel's name switcher, the side bar's (always built) and
 * the preferred-name check each asked the node for the same list.
 */

// Long enough to cover startup, short enough that a name registered in Hub
// shows the next time Settings or the switcher loads.
const FRESH_MS = 30_000;

const inflight = new Map<string, Promise<string[]>>();
const answered = new Map<string, { names: string[]; at: number }>();

export function fetchOwnNames(address: string): Promise<string[]> {
  const known = answered.get(address);
  if (known && Date.now() - known.at < FRESH_MS) {
    return Promise.resolve(known.names);
  }
  const pending = inflight.get(address);
  if (pending) return pending;

  const request = (async () => {
    const response = await fetch(`/names/address/${address}`);
    if (!response.ok) throw new Error('Failed to fetch names');
    const data: unknown = await response.json();
    const names = (Array.isArray(data) ? data : [])
      .map((item) => (item as { name?: unknown })?.name)
      .filter((name): name is string => typeof name === 'string' && !!name);
    answered.set(address, { names, at: Date.now() });
    return names;
  })().finally(() => inflight.delete(address));
  inflight.set(address, request);
  return request;
}

/** Tests: forget every answer. */
export function resetOwnNames(): void {
  inflight.clear();
  answered.clear();
}
