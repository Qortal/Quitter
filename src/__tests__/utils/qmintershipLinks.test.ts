import { describe, expect, it } from 'vitest';
import {
  explorerAccountLink,
  explorerBlockLink,
  explorerTxLink,
  parseQMintershipLink,
} from '../../utils/qmintershipLinks';

const SIG =
  '625A8fPvQ9oZGsXvCa2ry3gyBFePwTgzgxxfgAWsMZhaXJLnN18QRjKZmYgU5QE2uxuzkK6qwKy74mYSomTHELmZ';
const ADDRESS = 'QT7UB5s2tx1ujsKFTZYiVNEKDyEE6mZEHe';
const AT = 'APr3tWBib5Ti77rm5NEggJcFt8pNem9bjq';

function page(url: string) {
  const link = parseQMintershipLink(url);
  if (!link) return null;
  const { url: _url, openUrl: _open, ...rest } = link;
  return rest;
}

describe('parseQMintershipLink', () => {
  it('reads the board: Home, Nominations and Decisions', () => {
    expect(page('qortal://APP/Q-Mintership')).toEqual({
      page: 'board',
      view: 'home',
    });
    expect(page('qortal://APP/Q-Mintership/nominations')).toEqual({
      page: 'board',
      view: 'nominations',
    });
    expect(
      page('qortal://APP/Q-Mintership/decisions?show=nominations&state=waiting')
    ).toEqual({ page: 'board', view: 'nominations' });
    expect(page('qortal://APP/Q-Mintership/decisions')).toEqual({
      page: 'board',
      view: 'decisions',
    });
  });

  it('reads nominations, decisions, polls and comments', () => {
    expect(page(`qortal://APP/Q-Mintership/nominations/${ADDRESS}`)).toEqual({
      page: 'nomination',
      who: ADDRESS,
    });
    expect(page('qortal://APP/Q-Mintership/nominations/Stone%20Golem')).toEqual(
      {
        page: 'nomination',
        who: 'Stone Golem',
      }
    );
    expect(page(`qortal://APP/Q-Mintership/decisions/${SIG}`)).toEqual({
      page: 'decision',
      signature: SIG,
    });
    // The older form still opens the decision.
    expect(page(`qortal://APP/Q-Mintership/decisions?d=${SIG}`)).toEqual({
      page: 'decision',
      signature: SIG,
    });
    expect(page('qortal://APP/Q-Mintership/decisions/polls/lvl5adm1')).toEqual({
      page: 'admin-poll',
      id: 'lvl5adm1',
    });
    expect(
      page('qortal://APP/Q-Mintership/comments/igorcoin/qmp-comment-abc-Xy12Zq')
    ).toEqual({
      page: 'comment',
      name: 'igorcoin',
      identifier: 'qmp-comment-abc-Xy12Zq',
    });
    expect(
      page('qortal://APP/Q-Mintership/history/card/Minter-board-card-bAcewe')
    ).toEqual({ page: 'legacy-card', identifier: 'Minter-board-card-bAcewe' });
  });

  it('reads the Explorer', () => {
    expect(
      page(`qortal://APP/Q-Mintership/explorer/account/${ADDRESS}/names`)
    ).toEqual({ page: 'account', who: ADDRESS, tab: 'names' });
    expect(page(`qortal://APP/Q-Mintership/explorer/account/igorcoin`)).toEqual(
      { page: 'account', who: 'igorcoin', tab: 'overview' }
    );
    expect(page(`qortal://APP/Q-Mintership/people/${ADDRESS}`)).toEqual({
      page: 'account',
      who: ADDRESS,
      tab: 'mintership',
    });
    expect(page(`qortal://APP/Q-Mintership/explorer/tx/${SIG}`)).toEqual({
      page: 'tx',
      signature: SIG,
    });
    expect(page(explorerBlockLink(2824768))).toEqual({
      page: 'block',
      height: 2824768,
    });
    expect(
      page('qortal://APP/Q-Mintership/explorer/transactions?type=all')
    ).toEqual({ page: 'section', section: 'transactions' });
    expect(
      page(`qortal://APP/Q-Mintership/explorer/compare/${ADDRESS}/${AT}`)
    ).toEqual({ page: 'compare', addresses: [ADDRESS, AT] });
    expect(
      page(`qortal://APP/Q-Mintership/explorer/sponsees/${ADDRESS}`)
    ).toEqual({ page: 'sponsees', address: ADDRESS });
    expect(page('qortal://APP/Q-Mintership/explorer/activity')).toEqual({
      page: 'section',
      section: 'activity',
    });
  });

  it('reads Propose nomination and + Propose', () => {
    expect(page(`qortal://APP/Q-Mintership/nominate?who=${ADDRESS}`)).toEqual({
      page: 'nominate',
      who: ADDRESS,
    });
    expect(
      page(`qortal://APP/Q-Mintership/propose/make-minter-admin?who=${ADDRESS}`)
    ).toEqual({ page: 'propose', kind: 'make-minter-admin', who: ADDRESS });
  });

  it('reads Q-Mintership+ links the same, and opens them in Q-Mintership', () => {
    const link = parseQMintershipLink(
      `qortal://APP/Q-Mintership+/nominations/${ADDRESS}.`
    );
    expect(link).toMatchObject({ page: 'nomination', who: ADDRESS });
    expect(link?.openUrl).toBe(
      `qortal://APP/Q-Mintership/nominations/${ADDRESS}`
    );
  });

  it('leaves other apps and broken signatures alone', () => {
    expect(parseQMintershipLink('qortal://APP/QM-Mintership')).toBeNull();
    expect(parseQMintershipLink('qortal://APP/Q-Minter')).toBeNull();
    expect(
      parseQMintershipLink('qortal://APP/Q-Mintership/explorer/tx/nope')
    ).toBeNull();
  });
});

describe('Explorer links', () => {
  it('opens a transaction, an account or a trade, and a block', () => {
    expect(explorerTxLink(SIG)).toBe(
      `qortal://APP/Q-Mintership/explorer/tx/${SIG}`
    );
    expect(explorerAccountLink(AT)).toBe(
      `qortal://APP/Q-Mintership/explorer/account/${AT}`
    );
    expect(explorerAccountLink(ADDRESS, 'trades')).toBe(
      `qortal://APP/Q-Mintership/explorer/account/${ADDRESS}/trades`
    );
    expect(explorerBlockLink(2824768)).toBe(
      'qortal://APP/Q-Mintership/explorer/transactions?type=all&blocks=from-2824768&span=1&order=oldest'
    );
  });
});
