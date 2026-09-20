import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  usePublish: () => ({ fetchPublish: vi.fn() }),
}));

vi.mock('../../components/Post', () => ({
  Post: ({ post }: { post: { data: { text: string } } }) => (
    <div>{post.data.text}</div>
  ),
}));

import { PostWrapper } from '../../components/PostWrapper';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { hiddenUsersAtom, hiddenWordsAtom } from '../../state/global/settings';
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
});
