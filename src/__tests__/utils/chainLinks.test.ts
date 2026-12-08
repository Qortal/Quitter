import { describe, expect, it } from 'vitest';
import {
  buildBlockLink,
  buildTradeLink,
  buildTransactionLink,
  chainLinkForPaste,
  chainLinkFromPath,
  chainLinkPath,
  findChainLinks,
  isAtAddress,
  isChainLink,
  isTransactionSignature,
  parseChainLink,
} from '../../utils/chainLinks';
import { isQortalAppOrWebsiteLink } from '../../utils/qortalAppLinks';

const SIG =
  '4uXyz9KeQPQ49qRHbL51G6Cqdfx6FRFUj8wJkGkSXpkqJLZAWq4P791mRm9qkpkv1GsiqhdqshW3MEj5FVjaM7tn';
const AT = 'APWdyNR2FZbCWkeUk17pey2Quh3SdDSaSE';
const BLOCK_SIG =
  'RAXzhEDhUxmSJWNHsnhUjam5FHGWZ4ysjVb825jnY4HQVfyQAzHH188YuuJG9XoFN3ummXrzMrDdAdSprB5KxodFjsCW47EoL69PhyhwmKKsT2Y8rnQ44THKGvrSR85fu87co3o6j8GBhgzc3MHr5QCdd7TSgUPpXCKuVBhmC7Yuknw';

describe('chain links', () => {
  it('tells signatures and AT addresses from other base58', () => {
    expect(isTransactionSignature(SIG)).toBe(true);
    expect(isAtAddress(AT)).toBe(true);
    // An account address and a public key are not.
    expect(isTransactionSignature('QeKt2DpDxUDbMbxRPPVPCaqGD9V93SB3W4')).toBe(
      false
    );
    expect(isAtAddress('QeKt2DpDxUDbMbxRPPVPCaqGD9V93SB3W4')).toBe(false);
    expect(
      isTransactionSignature('J7fcRV2sLgB2QwwksxhrxGjcMXPRobSGPuXZBAJs9XoL')
    ).toBe(false);
    // 0, O, I and l are not base58.
    expect(isTransactionSignature(`${SIG.slice(0, -1)}0`)).toBe(false);
  });

  it('builds and reads transaction and trade links', () => {
    const tx = buildTransactionLink(SIG);
    const trade = buildTradeLink(AT);
    expect(tx).toBe(`qortal://APP/Torq/tx/${SIG}`);
    expect(parseChainLink(tx)).toEqual({ kind: 'tx', url: tx, signature: SIG });
    expect(parseChainLink(`${trade}.`)).toEqual({
      kind: 'trade',
      url: trade,
      atAddress: AT,
    });
    expect(parseChainLink(`qortal://app/torq/TX/${SIG}`)?.kind).toBe('tx');
  });

  it('reads only Torq links with a real signature or AT address', () => {
    expect(parseChainLink(`qortal://APP/Other/tx/${SIG}`)).toBeNull();
    expect(parseChainLink('qortal://APP/Torq/tx/short')).toBeNull();
    expect(parseChainLink(`qortal://APP/Torq/trade/${SIG}`)).toBeNull();
    expect(parseChainLink(`qortal://APP/Torq/tx/${SIG}/more`)).toBeNull();
  });

  it('is not taken for a link to the Torq app', () => {
    expect(isQortalAppOrWebsiteLink(buildTransactionLink(SIG))).toBe(false);
    expect(isQortalAppOrWebsiteLink(buildTradeLink(AT))).toBe(false);
    expect(isQortalAppOrWebsiteLink('qortal://APP/Torq')).toBe(true);
  });

  it('finds each link once, whole links only', () => {
    const tx = buildTransactionLink(SIG);
    const trade = buildTradeLink(AT);
    const text = `Bought it ${tx}, see ${trade} and ${tx} again ${tx}/more`;
    expect(findChainLinks(text).map((link) => link.url)).toEqual([tx, trade]);
    expect(isChainLink(tx)).toBe(true);
  });

  it('turns a pasted signature or AT address into its link', () => {
    expect(chainLinkForPaste(`  ${SIG}\n`)).toBe(buildTransactionLink(SIG));
    expect(chainLinkForPaste(AT)).toBe(buildTradeLink(AT));
    expect(chainLinkForPaste(`look ${SIG}`)).toBeNull();
    expect(chainLinkForPaste('QeKt2DpDxUDbMbxRPPVPCaqGD9V93SB3W4')).toBeNull();
  });

  it("names Torq's page for each link", () => {
    expect(chainLinkPath(parseChainLink(buildTransactionLink(SIG))!)).toBe(
      `/tx/${SIG}`
    );
    expect(chainLinkPath(parseChainLink(buildTradeLink(AT))!)).toBe(
      `/trade/${AT}`
    );
  });

  it('links a block by its height or its signature', () => {
    const byHeight = buildBlockLink(2824768);
    const bySignature = buildBlockLink(BLOCK_SIG);
    expect(byHeight).toBe('qortal://APP/Torq/block/2824768');
    expect(parseChainLink(byHeight)).toEqual({
      kind: 'block',
      url: byHeight,
      ref: '2824768',
    });
    expect(parseChainLink(bySignature)?.kind).toBe('block');
    expect(parseChainLink('qortal://APP/Torq/block/0')).toBeNull();
    expect(parseChainLink(`qortal://APP/Torq/block/${SIG}`)).toBeNull();
    expect(chainLinkPath(parseChainLink(byHeight)!)).toBe('/block/2824768');
    expect(chainLinkFromPath('/block/2824768')?.kind).toBe('block');
    expect(chainLinkFromPath(`/trade/${AT}`)?.kind).toBe('trade');
    expect(chainLinkFromPath('/block/nope')).toBeNull();
    // A pasted block signature becomes its link; a bare number stays text.
    expect(chainLinkForPaste(BLOCK_SIG)).toBe(bySignature);
    expect(chainLinkForPaste('2824768')).toBeNull();
    expect(findChainLinks(`see ${byHeight}`).map((link) => link.url)).toEqual([
      byHeight,
    ]);
    expect(isQortalAppOrWebsiteLink(byHeight)).toBe(false);
  });
});
