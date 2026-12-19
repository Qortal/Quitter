import { describe, expect, it } from 'vitest';
import { followEditedPlainLinks } from '../../utils/plainQortalLinks';

const link = 'qortal://APP/Q-Shop/Esmeralda/product-1';

describe('followEditedPlainLinks', () => {
  it('follows a letter taken out of a link kept as text', () => {
    const edited = 'qortal://APP/Q-Shop/Esmeralda/product-';
    expect(
      followEditedPlainLinks([link], `Look ${link} here`, `Look ${edited} here`)
    ).toEqual([edited]);
  });

  it('follows letters typed in the middle or at the end of the link', () => {
    const middle = 'qortal://APP/Q-ShopX/Esmeralda/product-1';
    expect(followEditedPlainLinks([link], link, middle)).toEqual([middle]);
    expect(followEditedPlainLinks([link], link, `${link}2`)).toEqual([
      `${link}2`,
    ]);
  });

  it('follows a link cut back to bare qortal:// and typed again', () => {
    expect(
      followEditedPlainLinks(['qortal://A'], 'qortal://A', 'qortal://')
    ).toEqual(['qortal://']);
    expect(
      followEditedPlainLinks(['qortal://'], 'qortal://', 'qortal://A')
    ).toEqual(['qortal://A']);
  });

  it('keeps the link listed when it is taken apart before qortal://', () => {
    expect(followEditedPlainLinks([link], link, link.slice(1))).toEqual([link]);
  });

  it('leaves the list alone for a space or words after the link', () => {
    const list = [link];
    expect(followEditedPlainLinks(list, link, `${link} `)).toBe(list);
    expect(followEditedPlainLinks(list, `${link} a`, `${link} ab`)).toBe(list);
  });

  it('never makes a card link plain because it was edited', () => {
    const card = 'qortal://APP/Q-Tube/channel/Alice/videos';
    const list = [link];
    expect(followEditedPlainLinks(list, card, `${card}x`)).toBe(list);
  });

  it('keeps the old link listed while another copy of it stands', () => {
    expect(
      followEditedPlainLinks([link], `${link} ${link}`, `${link}x ${link}`)
    ).toEqual([link, `${link}x`]);
  });
});
