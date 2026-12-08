import { cached, rawJson, searchCore, textField } from './qappData';

/**
 * QBounty (Mugician's bounty board, published under QBounty and RnG; its
 * code checked as published under RnG 2026-09-08). A bounty is DOCUMENT
 * `qbounty-b-<id>` under its owner, a submission `qbounty-s-<id>-<ts>` under
 * the hunter. The app shares `qortal://APP/QBounty/?b=<id>`, and reads the
 * id from the query, the hash or the path.
 */

export type QBountyLink = { kind: 'qbounty'; url: string; bountyId: string };

/** `rest` is the link after `qortal://APP/QBounty`. */
export function parseQBountyLink(
  url: string,
  rest: string
): QBountyLink | null {
  const match = /(?:^|[/?#&])b=([a-f0-9]{4,32})(?![a-z0-9])/i.exec(rest);
  return match
    ? { kind: 'qbounty', url, bountyId: match[1].toLowerCase() }
    : null;
}

export const QBOUNTY_CATEGORIES: Record<string, string> = {
  dev: 'Development',
  design: 'Design',
  content: 'Content',
  video: 'Video',
  test: 'Testing',
  community: 'Community',
  onboard: 'Onboarding',
  other: 'Other',
};

const COINS = ['QORT', 'BTC', 'LTC', 'DOGE', 'DGB', 'RVN', 'ARRR'];

export interface QBountyDetails {
  owner: string;
  title: string;
  description: string;
  category: string;
  reward: number;
  coin: string;
  status: 'open' | 'awarded' | 'closed';
  /** YYYY-MM-DD, or empty. */
  deadline: string;
  winner: string;
  newcomer: boolean;
  submissions: number;
}

export function parseQBounty(
  owner: string,
  data: unknown,
  submissions = 0
): QBountyDetails | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const bounty = data as Record<string, unknown>;
  const title = textField(bounty.title, 120);
  const reward = Number(bounty.reward);
  const status = textField(bounty.status, 12);
  if (!title || !(reward > 0)) return null;
  const coin = textField(bounty.coin, 8).toUpperCase();
  const deadline = textField(bounty.deadline, 10);
  return {
    owner,
    title,
    description: textField(bounty.desc, 600),
    category:
      QBOUNTY_CATEGORIES[textField(bounty.category, 20)] ||
      QBOUNTY_CATEGORIES.other,
    reward,
    coin: COINS.includes(coin) ? coin : 'QORT',
    status: status === 'awarded' || status === 'closed' ? status : 'open',
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : '',
    winner: textField(bounty.winner, 40),
    newcomer: bounty.newcomer === true,
    submissions,
  };
}

export function loadQBounty(bountyId: string): Promise<QBountyDetails | null> {
  return cached(`qbounty:${bountyId}`, async () => {
    const identifier = `qbounty-b-${bountyId}`;
    const [rows, entries] = await Promise.all([
      searchCore({
        service: 'DOCUMENT',
        identifier,
        mode: 'ALL',
        limit: '20',
      }),
      searchCore({
        service: 'DOCUMENT',
        identifier: `qbounty-s-${bountyId}-`,
        prefix: 'true',
        mode: 'ALL',
        limit: '0',
      }).catch(() => []),
    ]);
    // The link names no owner and anyone can copy an id: the first to
    // publish it is the bounty.
    const first = rows
      .filter((row) => row.identifier === identifier && row.name)
      .sort((a, b) => (a.created || 0) - (b.created || 0))[0];
    if (!first?.name) return null;
    return parseQBounty(
      first.name,
      await rawJson('DOCUMENT', first.name, identifier),
      entries.filter((row) =>
        row.identifier?.startsWith(`qbounty-s-${bountyId}-`)
      ).length
    );
  });
}
