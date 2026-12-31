import { describe, expect, it } from 'vitest';
// @ts-expect-error -- the reference module is plain JavaScript, without types
import * as reference from '../../../docs/torq-standard-comments.mjs';
import page from '../../../docs/torq-standard-comments.md?raw';

const bytes = (text: string) => new TextEncoder().encode(text).length;

// The tip vector of the standard (section 16): a comment written in SubWire on
// a SubWire article by Simon James, tipping him 5 QORT.
const SIGNATURE =
  '5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C';
const ARTICLE = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-AbCdEfGhIjKlMnO-v1';
const TEXT = 'Thanks for this one!';
const DESCRIPTION =
  '~tqc1~~a:SubWire~~r:435d51c8fc0d6319~~tip:5:5HzeBMBKyC4jWPv9~\nThanks for this one!';
const BODY =
  '{"tqc":1,"text":"Thanks for this one!","tip":{"signature":"5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C","amount":5}}';

describe('the comments reference module (docs/torq-standard-comments.mjs)', () => {
  it('builds the tip vector byte for byte', async () => {
    const subject = reference.subjects.qdn('DOCUMENT', 'Simon James', ARTICLE);
    expect(await reference.threadKey(subject)).toBe('13e0162893117490');

    const tip = {
      amountText: reference.tipAmountText(5),
      signature: SIGNATURE,
    };
    const description = reference.buildDescription({
      app: 'SubWire',
      answersKey: await reference.nameKey('Simon James'),
      tip,
      text: TEXT,
    });
    expect(description).toBe(DESCRIPTION);
    expect(bytes(description)).toBe(82);

    const body = reference.buildBody({
      text: TEXT,
      extras: { tip: { signature: SIGNATURE, amount: 5 } },
    });
    expect(body).toBe(BODY);
    expect(bytes(body)).toBe(161);
    expect(reference.bodyGoesOnChain(body)).toBe(true);
  });

  it('reads the tip back from the description and the body', () => {
    const parsed = reference.parseDescription(DESCRIPTION);
    expect(parsed.tip).toEqual({
      amountText: '5',
      sigStart: '5HzeBMBKyC4jWPv9',
    });
    expect(parsed.tags).toEqual([]);
    expect(parsed.text).toBe(TEXT);
    const bodyTip = reference.readBodyTip(JSON.parse(BODY));
    expect(bodyTip).toEqual({ signature: SIGNATURE, amount: 5 });
    expect(reference.tipsAgree(parsed.tip, bodyTip)).toBe(true);
    expect(reference.tipAmountText(12.25)).toBe('12.25');
    expect(reference.tipAmountText(0.5)).toBe('0.5');
  });

  it('matches the vector rows of the page', () => {
    expect(page).toContain('`13e0162893117490`');
    expect(page).toContain(
      `\`${DESCRIPTION.replace('\n', '`⏎`')}\` (82 bytes)`
    );
    expect(page).toContain(`\`${BODY}\`: 161 bytes, so on the chain`);
  });
});
