/**
 * Acting from a chain card: buying, voting. Hub shows its own window with
 * the live price and fees, so nothing here spends anything until the
 * reader agrees there.
 */

import type { TradeInfo } from './chainTx';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/** Hub can answer with `{ error }` instead of rejecting. */
function throwOnError(result: unknown): unknown {
  if (result && typeof result === 'object' && 'error' in result) {
    const { error } = result as { error?: unknown };
    if (error) throw new Error(typeof error === 'string' ? error : 'Failed');
  }
  return result;
}

export async function buyNameForSale(name: string): Promise<unknown> {
  return throwOnError(
    await qortalRequest({ action: 'BUY_NAME', nameForSale: name })
  );
}

/** Starts Hub's trade bot on the offer. The trade takes a few blocks. */
export async function buyTradeOffer(trade: TradeInfo): Promise<unknown> {
  return throwOnError(
    await qortalRequest({
      action: 'CREATE_TRADE_BUY_ORDER',
      crosschainAtInfo: [{ qortalAtAddress: trade.atAddress }],
      foreignBlockchain: trade.blockchain,
    })
  );
}

export async function voteOnPoll(pollName: string, optionIndex: number) {
  return throwOnError(
    await qortalRequest({ action: 'VOTE_ON_POLL', pollName, optionIndex })
  );
}
