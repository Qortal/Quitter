/**
 * Payments and name owners read from Core, shared by SuperLikes and tipped
 * comments. No qapp-core here: the feed's count batch imports superLikes.ts,
 * which imports this file.
 */

const OWNER_TTL_MS = 10 * 60 * 1000;
/** A payment not found yet, or not in a block yet, is asked again after this. */
const MISSING_PAYMENT_RETRY_MS = 60 * 1000;

export type PaymentTx = {
  type?: string;
  signature?: string;
  recipient?: string;
  creatorAddress?: string;
  amount?: string | number;
  timestamp?: number;
  /** Missing while the transaction waits to go into a block. */
  blockHeight?: number;
};

/**
 * Core also answers with transactions that aren't in a block yet, and one
 * of those can still turn invalid (e.g. two payments spending one balance).
 */
export const isConfirmed = (tx: PaymentTx | null | undefined) =>
  !!tx && typeof tx.blockHeight === 'number' && tx.blockHeight > 0;

const owners = new Map<
  string,
  { at: number; address: Promise<string | null> }
>();
const payments = new Map<string, Promise<PaymentTx | null>>();

export async function fetchOwner(name: string): Promise<string | null> {
  const response = await fetch(`/names/${encodeURIComponent(name)}`);
  if (!response.ok) return null;
  const data = (await response.json()) as { owner?: unknown };
  return typeof data.owner === 'string' ? data.owner : null;
}

/** The address that owns a name, or null when it has none. Cached for a while. */
export function ownerAddress(name: string): Promise<string | null> {
  const key = name.trim().toLowerCase();
  const hit = owners.get(key);
  if (hit && Date.now() - hit.at < OWNER_TTL_MS) return hit.address;
  const address = fetchOwner(name).catch(() => null);
  owners.set(key, { at: Date.now(), address });
  // A miss is asked again next time: the lookup may only have failed.
  void address.then((value) => {
    if (!value && owners.get(key)?.address === address) owners.delete(key);
  });
  return address;
}

/**
 * A transaction by its signature. One in a block is final and kept for the
 * session; one not found yet, or not in a block yet, is asked again later.
 */
export function fetchPayment(signature: string): Promise<PaymentTx | null> {
  const hit = payments.get(signature);
  if (hit) return hit;
  const payment = (async () => {
    const response = await fetch(
      `/transactions/signature/${encodeURIComponent(signature)}`
    );
    if (!response.ok) return null;
    return (await response.json()) as PaymentTx;
  })().catch(() => null);
  payments.set(signature, payment);
  void payment.then((tx) => {
    if (isConfirmed(tx)) return;
    setTimeout(() => {
      if (payments.get(signature) === payment) payments.delete(signature);
    }, MISSING_PAYMENT_RETRY_MS);
  });
  return payment;
}

/** A few at a time, so a busy thread doesn't flood the node. */
export async function mapPool<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker())
  );
  return results;
}

/** Tests only. */
export function resetChainPaymentCaches() {
  owners.clear();
  payments.clear();
}
