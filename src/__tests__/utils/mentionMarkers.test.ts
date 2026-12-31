import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  accountMentionKinds,
  accountMentionTail,
  mentionMarkers,
  mentionedNames,
  nameOwner,
  resetNameOwners,
  torqSearchPrefix,
} from '../../utils/mentionMarkers';

/** Who owns each name, as the node's /names answers. */
const OWNERS: Record<string, string> = {
  alice: 'QALICE',
  'Simon James': 'QSIMON',
  'Simon Two': 'QSIMON',
  'Q-Tube': 'QTUBE',
  MySite: 'QSITE',
};

const fetchMock = vi.fn(async (url: string) => {
  const name = decodeURIComponent(url.replace('/names/', ''));
  const owner = OWNERS[name];
  return owner
    ? new Response(JSON.stringify({ name, owner }), { status: 200 })
    : new Response('Name not found', { status: 404 });
});

const hash = async (value: string) => `h(${value})`;

beforeEach(() => {
  resetNameOwners();
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mentionedNames', () => {
  it('reads both ways of writing a mention, in order', () => {
    expect(mentionedNames('@{Simon James} meet @alice and @bob_2 ')).toEqual([
      'Simon James',
      'alice',
      'bob_2',
    ]);
  });

  it('leaves out addresses and text that only has an @ in it', () => {
    expect(mentionedNames('mail me@example.com or @ ')).toEqual([]);
  });
});

describe('mentionMarkers', () => {
  it('marks the first person a post mentions, by name', async () => {
    expect(
      await mentionMarkers('Hi @alice and @{Simon James}', {
        author: 'carol',
        hash,
      })
    ).toEqual(['~@h(alice)~']);
  });

  it('marks the first person a SuperLike doesn’t already tell', async () => {
    const markers = await mentionMarkers(
      '@dave lovely, and @carol @{Simon James} should see this',
      { author: 'carol', hash, superLikeOn: 'Dave' }
    );
    expect(markers).toEqual(['~sl@h(Simon James)~']);
  });

  it('marks no one when a SuperLike only names its sender and receiver', async () => {
    expect(
      await mentionMarkers('@dave from @carol', {
        author: 'carol',
        hash,
        superLikeOn: 'dave',
      })
    ).toEqual([]);
  });

  it('marks the first person a reply doesn’t already tell', async () => {
    const markers = await mentionMarkers(
      '@Dave thanks, @carol here: @{Simon James} knows',
      { author: 'carol', hash, replyTo: 'dave' }
    );
    expect(markers).toEqual(['~@h(Simon James)~']);
    expect(
      await mentionMarkers('@dave from @carol', {
        author: 'carol',
        hash,
        replyTo: 'dave',
      })
    ).toEqual([]);
  });

  it('marks the owners of the Q-App and website a post opens', async () => {
    const markers = await mentionMarkers(
      'Watch on qortal://APP/Q-Tube, read qortal://WEBSITE/MySite.',
      { author: 'alice', hash }
    );
    expect(markers).toEqual(['~qapp@h(QTUBE)~', '~web@h(QSITE)~']);
  });

  it('counts a widget as its Q-App and a page as its website', async () => {
    const markers = await mentionMarkers(
      'qortal://APP/Q-Tube?identifier=go-widget-latest and ' +
        'qortal://WEBSITE/MySite/blog/post-1.html',
      { author: 'alice', hash }
    );
    expect(markers).toEqual(['~qapp@h(QTUBE)~', '~web@h(QSITE)~']);
  });

  it('leaves out a page inside a Q-App, which is someone else’s', async () => {
    expect(
      await mentionMarkers('qortal://APP/Q-Tube/video/alice/vid_1', {
        author: 'alice',
        hash,
      })
    ).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('doesn’t tell anyone about their own app, under any of their names', async () => {
    expect(
      await mentionMarkers('My site: qortal://WEBSITE/Simon%20Two', {
        author: 'Simon James',
        hash,
      })
    ).toEqual([]);
  });

  it('leaves the mark out when the node can’t say who owns the name', async () => {
    expect(
      await mentionMarkers('qortal://APP/Gone', { author: 'alice', hash })
    ).toEqual([]);
  });

  it('puts the person first, then the Q-App, then the website', async () => {
    expect(
      await mentionMarkers(
        'qortal://WEBSITE/MySite @alice qortal://APP/Q-Tube',
        { author: 'carol', hash }
      )
    ).toEqual(['~@h(alice)~', '~qapp@h(QTUBE)~', '~web@h(QSITE)~']);
  });
});

describe('nameOwner', () => {
  it('asks once per name, and again after a failed lookup', async () => {
    expect(await nameOwner('alice')).toBe('QALICE');
    expect(await nameOwner('ALICE')).toBe('QALICE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await nameOwner('Q-Tube')).toBe('');
    expect(await nameOwner('Q-Tube')).toBe('QTUBE');
  });
});

describe('finding an account’s marks', () => {
  it('reads which marks a description carries', () => {
    const description = 'tag ~qapp@h(QSITE)~ ~web@h(QSITE)~';
    expect(accountMentionKinds(description, 'h(QSITE)')).toEqual([
      'app',
      'website',
    ]);
    expect(accountMentionKinds(description, 'h(QTUBE)')).toEqual([]);
    expect(accountMentionKinds(undefined, 'h(QSITE)')).toEqual([]);
  });

  it('searches with what both of an account’s marks end in', () => {
    const tail = accountMentionTail('h(QSITE)');
    expect('~qapp@h(QSITE)~').toContain(tail);
    expect('~web@h(QSITE)~').toContain(tail);
  });

  it('cuts the start every Torq identifier shares from a post prefix', () => {
    expect(torqSearchPrefix('APPHASH.~x-post12-00000000000000-')).toBe(
      'APPHASH.~x-'
    );
  });
});
