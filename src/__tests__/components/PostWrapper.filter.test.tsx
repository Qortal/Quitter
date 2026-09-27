import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  usePublish: () => ({ fetchPublish: vi.fn() }),
  useGlobal: () => ({ auth: { name: 'alice' } }),
}));

vi.mock('../../components/Post', () => ({
  Post: ({ post }: { post: { data: { text: string } } }) => (
    <div>{post.data.text}</div>
  ),
}));

import { PostWrapper } from '../../components/PostWrapper';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { hiddenUsersAtom, hiddenWordsAtom } from '../../state/global/settings';
import {
  saveOptimisticEdit,
  optimisticEditsAtom,
} from '../../utils/optimisticEdit';
import { blockedNamesAtom } from '../../state/global/blockedNames';
import { HIDDEN_POST_MARKER } from '../../utils/contentFilters';

const post = {
  data: { text: 'This is spam today', timestamp: 1, name: 'bob' },
  qortalMetadata: {
    name: 'bob',
    identifier: 'POST_1',
    service: 'DOCUMENT',
  },
} as any;

describe('PostWrapper content filter', () => {
  it('hides posts that contain a hidden word', () => {
    const store = createTestStore([[hiddenWordsAtom, ['spam']]]);
    const Wrapper = jotaiWrapper(store);

    render(
      <Wrapper>
        <PostWrapper post={post} />
      </Wrapper>
    );

    expect(screen.queryByText('This is spam today')).not.toBeInTheDocument();
    expect(document.querySelector(`[${HIDDEN_POST_MARKER}]`)).toBeTruthy();
  });

  it('keeps an opened post visible when the filter is ignored', () => {
    const store = createTestStore([[hiddenWordsAtom, ['spam']]]);
    const Wrapper = jotaiWrapper(store);

    render(
      <Wrapper>
        <PostWrapper post={post} ignoreContentFilter />
      </Wrapper>
    );

    expect(screen.getByText('This is spam today')).toBeInTheDocument();
    expect(document.querySelector(`[${HIDDEN_POST_MARKER}]`)).toBeNull();
  });

  it('shows a hidden user post when the profile visit ignores that filter', () => {
    const store = createTestStore([
      [hiddenUsersAtom, ['bob']],
      [hiddenWordsAtom, []],
    ]);
    const Wrapper = jotaiWrapper(store);

    render(
      <Wrapper>
        <PostWrapper post={post} ignoreHiddenUserFilter />
      </Wrapper>
    );

    expect(screen.getByText('This is spam today')).toBeInTheDocument();
  });

  it('still hides filtered words when only the user filter is ignored', () => {
    const store = createTestStore([
      [hiddenUsersAtom, ['bob']],
      [hiddenWordsAtom, ['spam']],
    ]);
    const Wrapper = jotaiWrapper(store);

    render(
      <Wrapper>
        <PostWrapper post={post} ignoreHiddenUserFilter />
      </Wrapper>
    );

    expect(screen.queryByText('This is spam today')).not.toBeInTheDocument();
  });

  it('hides posts from a Qortal blocked name instead of leaving a loader', () => {
    const store = createTestStore([[blockedNamesAtom, new Set(['bob'])]]);
    const Wrapper = jotaiWrapper(store);

    render(
      <Wrapper>
        <PostWrapper post={post} />
      </Wrapper>
    );

    expect(screen.queryByText('This is spam today')).not.toBeInTheDocument();
    expect(document.querySelector(`[${HIDDEN_POST_MARKER}]`)).toBeTruthy();
  });

  it('hides posts from a hidden user', () => {
    const store = createTestStore([[hiddenUsersAtom, ['bob']]]);
    const Wrapper = jotaiWrapper(store);

    render(
      <Wrapper>
        <PostWrapper post={post} />
      </Wrapper>
    );

    expect(screen.queryByText('This is spam today')).not.toBeInTheDocument();
    expect(document.querySelector(`[${HIDDEN_POST_MARKER}]`)).toBeTruthy();
  });

  it("still shows a hidden user reply under the viewer's own post", () => {
    const store = createTestStore([[hiddenUsersAtom, ['bob']]]);
    const Wrapper = jotaiWrapper(store);
    const reply = {
      data: {
        text: 'Nice post alice',
        timestamp: 2,
        name: 'bob',
        location: {
          name: 'alice',
          identifier: 'POST_1',
          service: 'DOCUMENT',
        },
      },
      qortalMetadata: {
        name: 'bob',
        identifier: 'REPLY_1',
        service: 'DOCUMENT',
      },
    } as any;

    render(
      <Wrapper>
        <PostWrapper post={reply} />
      </Wrapper>
    );

    expect(screen.getByText('Nice post alice')).toBeInTheDocument();
    expect(document.querySelector(`[${HIDDEN_POST_MARKER}]`)).toBeNull();
  });

  it('shows an edited body before the publish finishes', () => {
    const store = createTestStore([
      [
        optimisticEditsAtom,
        saveOptimisticEdit({}, 'bob', 'POST_1', {
          text: 'Edited already',
          timestamp: 3,
          name: 'bob',
        }),
      ],
    ]);
    const Wrapper = jotaiWrapper(store);

    render(
      <Wrapper>
        <PostWrapper post={post} />
      </Wrapper>
    );

    expect(screen.getByText('Edited already')).toBeInTheDocument();
    expect(screen.queryByText('This is spam today')).not.toBeInTheDocument();
  });
});
