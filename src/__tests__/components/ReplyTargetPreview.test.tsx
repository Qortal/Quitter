import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { createStore, Provider } from 'jotai';

vi.mock('qapp-core', () => ({
  formatTimestamp: () => '2h',
  useGlobal: () => ({}),
}));

const parent = vi.hoisted(() => ({
  current: {
    parentPost: null as unknown,
    parentName: '',
    isLoadingParent: false,
  },
}));

vi.mock('../../hooks/useParentPost', () => ({
  useParentPost: () => parent.current,
}));

vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: ({ name }: { name: string }) => (
    <span data-testid="avatar">{name}</span>
  ),
}));

vi.mock('../../components/QortalDisplayName', () => ({
  QortalDisplayName: ({ name }: { name: string }) => <>{name}</>,
}));

vi.mock('../../components/QuotedPostMedia', () => ({
  QuotedPostMedia: ({ imageUrls }: { imageUrls: string[] }) =>
    imageUrls.length ? (
      <div data-testid="reply-target-media">{imageUrls.length}</div>
    ) : null,
}));

vi.mock('../../components/PostAttachments', () => ({
  PostAttachments: () => null,
}));

vi.mock('../../components/NewPostInput', () => ({
  NewPostInput: ({ placeholder }: { placeholder?: string }) => (
    <div data-testid="composer">{placeholder}</div>
  ),
}));

import { ReplyTargetPreview } from '../../components/ReplyTargetPreview';
import { NewPostModal } from '../../components/NewPostModal';

function parentPost(data: Record<string, unknown>) {
  return {
    qortalMetadata: {
      name: 'Esmeralda',
      identifier: 'post-esme',
      service: 'DOCUMENT',
      created: 1,
    },
    data,
  };
}

function renderPreview() {
  return render(
    <Provider store={createStore()}>
      <ThemeProvider theme={createTheme()}>
        <ReplyTargetPreview name="Esmeralda" identifier="post-esme" />
      </ThemeProvider>
    </Provider>
  );
}

/** jsdom has no layout. Make the parent taller than the space above the composer. */
function fakeOverflow(tall: boolean) {
  const scroll = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'scrollHeight'
  );
  const client = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'clientHeight'
  );
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get: () => (tall ? 600 : 80),
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => 240,
  });
  return () => {
    if (scroll)
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', scroll);
    if (client)
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', client);
  };
}

describe('ReplyTargetPreview', () => {
  let restoreLayout = () => {};

  beforeEach(() => {
    parent.current = {
      parentPost: null,
      parentName: '',
      isLoadingParent: false,
    };
  });

  afterEach(() => {
    restoreLayout();
    restoreLayout = () => {};
  });

  it('shows the author, text and images of the post being replied to', () => {
    parent.current.parentPost = parentPost({
      text: 'Im coming with @{Simon James}!',
      images: [{ src: 'data:image/png;base64,AAAA' }],
    });

    renderPreview();

    expect(screen.getByTestId('reply-target')).toHaveTextContent('Esmeralda');
    expect(
      screen.getByText('Im coming with @Simon James!')
    ).toBeInTheDocument();
    expect(screen.getByTestId('reply-target-media')).toBeInTheDocument();
  });

  it('lists the options of a poll being replied to', () => {
    parent.current.parentPost = parentPost({
      text: 'Pick one',
      poll: {
        options: [
          { id: 'opt_1', text: 'Tea' },
          { id: 'opt_2', text: 'Coffee' },
        ],
      },
    });

    renderPreview();

    expect(screen.getByTestId('reply-target-poll')).toHaveTextContent('Tea');
    expect(screen.getByTestId('reply-target-poll')).toHaveTextContent('Coffee');
  });

  it('offers the full post only when it does not fit above the composer', () => {
    restoreLayout = fakeOverflow(false);
    parent.current.parentPost = parentPost({ text: 'Short' });

    renderPreview();

    expect(screen.queryByTestId('reply-target-toggle')).not.toBeInTheDocument();
  });

  it('opens the full post and folds it back', async () => {
    restoreLayout = fakeOverflow(true);
    parent.current.parentPost = parentPost({
      text: 'A long post\n'.repeat(40),
    });
    const user = userEvent.setup();

    renderPreview();

    const toggle = await screen.findByTestId('reply-target-toggle');
    expect(toggle).toHaveTextContent('Show full post');
    expect(screen.getByTestId('reply-target')).toHaveAttribute(
      'data-expanded',
      'false'
    );

    await user.click(toggle);
    expect(screen.getByTestId('reply-target')).toHaveAttribute(
      'data-expanded',
      'true'
    );
    expect(screen.getByTestId('reply-target-toggle')).toHaveTextContent(
      'Show less'
    );

    await user.click(screen.getByTestId('reply-target-toggle'));
    expect(screen.getByTestId('reply-target')).toHaveAttribute(
      'data-expanded',
      'false'
    );
  });

  it('opens the full post when the clipped text is tapped', async () => {
    restoreLayout = fakeOverflow(true);
    parent.current.parentPost = parentPost({
      text: 'A long post\n'.repeat(40),
    });
    const user = userEvent.setup();

    renderPreview();

    await screen.findByTestId('reply-target-toggle');
    await user.click(screen.getByTestId('reply-target-content'));
    expect(screen.getByTestId('reply-target')).toHaveAttribute(
      'data-expanded',
      'true'
    );
  });

  it('decrypts a group post before showing it', async () => {
    const plain = btoa(
      unescape(encodeURIComponent(JSON.stringify({ text: 'Members only' })))
    );
    const qortalRequest = vi.fn(async () => plain);
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequest }
    ).qortalRequest = qortalRequest;
    parent.current.parentPost = parentPost({
      encryptedContent: 'cipher',
      groupId: 42,
    });

    renderPreview();

    expect(await screen.findByText('Members only')).toBeInTheDocument();
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'DECRYPT_QORTAL_GROUP_DATA',
      groupId: 42,
      base64: 'cipher',
    });
  });

  it('says the post is encrypted when it cannot be decrypted', async () => {
    (
      globalThis as unknown as { qortalRequest: () => Promise<string> }
    ).qortalRequest = vi.fn(async () => {
      throw new Error('not a member');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    parent.current.parentPost = parentPost({
      encryptedContent: 'cipher',
      groupId: 42,
    });

    renderPreview();

    expect(await screen.findByText('Encrypted post')).toBeInTheDocument();
  });

  it('shows a placeholder while the post loads and nothing if it is gone', () => {
    parent.current.isLoadingParent = true;
    const { rerender } = renderPreview();
    expect(screen.getByTestId('reply-target-loading')).toBeInTheDocument();

    parent.current.isLoadingParent = false;
    rerender(
      <Provider store={createStore()}>
        <ThemeProvider theme={createTheme()}>
          <ReplyTargetPreview name="Esmeralda" identifier="post-esme" />
        </ThemeProvider>
      </Provider>
    );
    expect(
      screen.queryByTestId('reply-target-loading')
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('reply-target')).not.toBeInTheDocument();
  });
});

describe('NewPostModal reply target', () => {
  beforeEach(() => {
    parent.current = {
      parentPost: parentPost({ text: 'Im coming with You!' }),
      parentName: 'Esmeralda',
      isLoadingParent: false,
    };
  });

  function renderModal(props: Partial<Parameters<typeof NewPostModal>[0]>) {
    return render(
      <Provider store={createStore()}>
        <ThemeProvider theme={createTheme()}>
          <NewPostModal open onClose={vi.fn()} onPost={vi.fn()} {...props} />
        </ThemeProvider>
      </Provider>
    );
  }

  it('shows the post being replied to above the composer', async () => {
    renderModal({
      isReplying: true,
      replyToUsername: 'Esmeralda',
      replyToIdentifier: 'post-esme',
    });

    const target = await screen.findByTestId('reply-target');
    const composer = screen.getByTestId('composer');
    expect(target).toHaveTextContent('Im coming with You!');
    expect(
      target.compareDocumentPosition(composer) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('leaves a new post without a reply target', async () => {
    renderModal({});
    await act(async () => {});
    expect(screen.getByTestId('composer')).toBeInTheDocument();
    expect(screen.queryByTestId('reply-target')).not.toBeInTheDocument();
  });

  it('leaves an edit without a reply target', async () => {
    renderModal({ isEditing: true });
    await waitFor(() =>
      expect(screen.getByTestId('composer')).toBeInTheDocument()
    );
    expect(screen.queryByTestId('reply-target')).not.toBeInTheDocument();
  });
});
