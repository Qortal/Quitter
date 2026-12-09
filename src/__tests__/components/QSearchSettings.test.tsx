import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { showError, showSuccess } from 'qapp-core';
import QSearchSettings from '../../components/qsearch/QSearchSettings';

vi.mock('qapp-core', async () => {
  const { createHash } = await import('node:crypto');
  // One object, as qapp-core memoizes it.
  const identifierOperations = {
    buildSearchPrefix: async (entity: string, parent: string) =>
      `APP-${entity}-${parent}-`,
  };
  return {
    useGlobal: () => ({ identifierOperations }),
    hashWordWithoutPublicSalt: async (word: string, length: number) =>
      createHash('sha256')
        .update(word)
        .digest('base64')
        .replace(/\+/g, '.')
        .replace(/\//g, '~')
        .replace(/_/g, '!')
        .replace(/=+$/, '')
        .slice(0, length),
    showError: vi.fn(),
    showSuccess: vi.fn(),
  };
});

const POST_PREFIX = 'APP-POST-ROOT-';

type Row = {
  name: string;
  identifier: string;
  created: number;
  metadata: { description: string };
};

let posts: Row[] = [];
let inIndex: Array<{ link: string }> = [];
const qortalRequest = vi.fn();

function post(name: string, tags: string[], created = Date.now()): Row {
  return {
    name,
    identifier: `${POST_PREFIX}${name}-${tags.join('-')}-${created}`,
    created,
    metadata: { description: tags.map((tag) => `~#${tag}~`).join(',') },
  };
}

/** Three people, three posts: ticked to start with. */
function busyTag(tag: string): Row[] {
  return ['alice', 'bob', 'carol'].map((name) => post(name, [tag]));
}

const ok = (data: unknown) => ({ ok: true, json: async () => data });

beforeEach(() => {
  posts = [];
  inIndex = [];
  qortalRequest.mockReset();
  qortalRequest.mockResolvedValue([{ signature: 'sig' }]);
  vi.stubGlobal('qortalRequest', qortalRequest);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/arbitrary/indices/Torq/idx-')) return ok(inIndex);
      const params = new URL(url, 'http://node').searchParams;
      if (
        params.get('identifier') === POST_PREFIX &&
        params.get('offset') === '0'
      ) {
        return ok(posts);
      }
      return ok([]);
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(showError).mockReset();
  vi.mocked(showSuccess).mockReset();
});

function renderSection() {
  render(
    <ThemeProvider theme={createTheme()}>
      <QSearchSettings />
    </ThemeProvider>
  );
}

/** A tag's row is its checkbox's label: the tag, then its counts. */
const checkbox = (tag: string) =>
  screen.getByRole('checkbox', {
    name: new RegExp(`^#${tag}(?![a-z0-9_])`),
  }) as HTMLInputElement;

function decode(data64: string): unknown {
  const bytes = Uint8Array.from(atob(data64), (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

describe('QSearchSettings', () => {
  it('lists tags two or more people use, ticking busy ones not in Q-Search yet', async () => {
    posts = [
      ...busyTag('coffee'),
      ...busyTag('qortal'),
      post('alice', ['tea']),
      post('bob', ['tea']),
      post('dave', ['solo']),
      post('dave', ['solo']),
      post('dave', ['solo']),
    ];
    inIndex = [{ link: 'qortal://APP/Torq/hashtag/qortal' }];
    renderSection();

    await screen.findByText('#coffee');
    expect(
      (
        screen.getByRole('checkbox', {
          name: 'Publish the entry for Torq itself',
        }) as HTMLInputElement
      ).checked
    ).toBe(true);
    expect(checkbox('coffee').checked).toBe(true);
    expect(checkbox('tea').checked).toBe(false);
    // Already in Q-Search: shown as such, and not ticked again.
    expect(checkbox('qortal').checked).toBe(false);
    expect(screen.getByText('In Q-Search')).toBeTruthy();
    expect(screen.queryByText('#solo')).toBeNull();
    expect(screen.getByText('2 posts · 2 people · today')).toBeTruthy();
  });

  it('publishes ten entries at a time under the Torq name, Torq first', async () => {
    const tags = Array.from({ length: 12 }, (_, index) => `tag${index}`);
    posts = tags.flatMap(busyTag);
    renderSection();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Publish 10 entries' })
    );
    await waitFor(() => expect(qortalRequest).toHaveBeenCalledTimes(1));

    const [{ action, resources }] = qortalRequest.mock.calls[0];
    expect(action).toBe('PUBLISH_MULTIPLE_QDN_RESOURCES');
    expect(resources).toHaveLength(20);
    expect(
      resources.every((resource: { name: string }) => resource.name === 'Torq')
    ).toBe(true);
    expect(
      resources
        .map((resource: { service: string }) => resource.service)
        .slice(0, 4)
    ).toEqual(['JSON', 'METADATA', 'JSON', 'METADATA']);
    expect(decode(resources[0].data64)).toEqual([
      { t: 'torq', n: 'Torq', c: 5, l: 'qortal://APP/Torq' },
      { t: 'social', n: 'Torq', c: 5, l: 'qortal://APP/Torq' },
      { t: 'quitter', n: 'Torq', c: 5, l: 'qortal://APP/Torq' },
      { t: 'posts', n: 'Torq', c: 5, l: 'qortal://APP/Torq' },
    ]);
    expect(decode(resources[3].data64)).toEqual({
      title: '#tag0 on Torq',
      description: 'Posts tagged #tag0 on Torq, newest first.',
    });
    expect(showSuccess).toHaveBeenCalled();

    // The rest go with the next approval.
    fireEvent.click(
      await screen.findByRole('button', { name: 'Publish 3 entries' })
    );
    await waitFor(() => expect(qortalRequest).toHaveBeenCalledTimes(2));
    expect(qortalRequest.mock.calls[1][0].resources).toHaveLength(6);
    expect(await screen.findAllByText('Sent')).toHaveLength(13);
    expect(
      screen.getByRole('button', { name: 'Nothing to publish' })
    ).toBeTruthy();
  });

  it('keeps everything ticked when publishing fails', async () => {
    posts = busyTag('coffee');
    qortalRequest.mockRejectedValueOnce(new Error('User declined request'));
    renderSection();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Publish 2 entries' })
    );
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith('User declined request')
    );
    expect(checkbox('coffee').checked).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Publish 2 entries' })
    ).toBeTruthy();
  });

  it("won't publish Torq's entry without a description", async () => {
    renderSection();
    const button = await screen.findByRole('button', {
      name: 'Publish 1 entry',
    });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: ' ' },
    });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it('still offers Torq itself when hashtags fail to load', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/arbitrary/indices/')) return ok([]);
        throw new Error('offline');
      })
    );
    renderSection();
    expect(
      await screen.findByText("Couldn't load hashtags from the node.")
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Publish 1 entry' })
    ).toBeTruthy();
  });

  it('says so when no tag has two people yet', async () => {
    posts = [post('dave', ['solo']), post('dave', ['solo'])];
    renderSection();
    expect(
      await screen.findByText('No hashtag has two people yet.')
    ).toBeTruthy();
  });
});
