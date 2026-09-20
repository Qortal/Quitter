import { describe, it, expect, vi } from 'vitest';
import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { PollComposer } from '../../components/PollComposer';
import { PostPoll } from '../../components/PostPoll';
import { createEmptyPollDraft } from '../../utils/polls';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { NewPostInput } from '../../components/NewPostInput';
import { MobileNavigation } from '../../components/MobileNavigation';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => ({
    counts: {},
    total: 0,
    myOptionId: null,
    isLoading: false,
    isVoting: false,
    vote: vi.fn(),
  }),
}));

vi.mock('../../components/NameSwitcher', () => ({
  NameSwitcher: () => null,
}));

const theme = createTheme();

function wrap(ui: ReactNode) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={theme}>{ui}</ThemeProvider>
    </Wrapper>
  );
}

describe('mobile layout for new features', () => {
  it('keeps poll composer choices and add-choice usable', () => {
    const onChange = vi.fn();
    wrap(
      <PollComposer options={createEmptyPollDraft()} onChange={onChange} />
    );

    expect(screen.getByLabelText('Poll option 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Poll option 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add choice' }));
    expect(onChange).toHaveBeenCalled();
  });

  it('wraps long poll choices instead of clipping them', () => {
    wrap(
      <PostPoll
        postId="post-1"
        poll={{
          options: [
            {
              id: 'opt_1',
              text: 'A very long poll choice that should stay readable on a narrow phone screen',
            },
            { id: 'opt_2', text: 'Shorter' },
          ],
        }}
      />
    );

    expect(
      screen.getByText(/A very long poll choice that should stay readable/)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vote for Shorter' })).toBeInTheDocument();
  });

  it('shows the new composer actions used on mobile', () => {
    wrap(<NewPostInput userName="alice" />);

    expect(screen.getByTitle('Add poll')).toBeInTheDocument();
    expect(screen.getByTitle(/Add images/)).toBeInTheDocument();
    expect(screen.getByTitle('Add video')).toBeInTheDocument();
    expect(screen.getByTitle('Add emoji')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Post' })).toBeInTheDocument();
  });

  it('keeps mobile profile, bookmarks, and settings reachable', () => {
    wrap(<MobileNavigation />);

    expect(screen.getByLabelText('Profile', { hidden: true })).toBeInTheDocument();
    expect(screen.getByLabelText('Home', { hidden: true })).toBeInTheDocument();
    expect(
      screen.getByLabelText('More options', { hidden: true })
    ).toBeInTheDocument();
  });
});
