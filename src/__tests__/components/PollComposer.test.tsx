import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const showError = vi.hoisted(() => vi.fn());
vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError,
  useGlobal: () => ({ auth: { name: 'alice', address: 'QAlice' } }),
}));

const compressImage = vi.hoisted(() => vi.fn(async (file: Blob) => file));
vi.mock('../../utils/postQdn', () => ({
  compressImage,
  fileToBase64: vi.fn(async () => 'SHRUNK'),
}));

import { PollComposer } from '../../components/PollComposer';
import { POLL_IMAGE_MAX_SIDE, POLL_IMAGE_QUALITY } from '../../constants/polls';
import { createEmptyPollDraft } from '../../utils/polls';
import { resetPollEligibilityCache } from '../../utils/pollEligibility';

function renderComposer(
  props: Partial<Parameters<typeof PollComposer>[0]> = {}
) {
  const onChange = vi.fn();
  render(
    <ThemeProvider theme={createTheme()}>
      <PollComposer
        options={createEmptyPollDraft()}
        onChange={onChange}
        {...props}
      />
    </ThemeProvider>
  );
  return { onChange };
}

describe('PollComposer', () => {
  beforeEach(() => {
    showError.mockReset();
    compressImage.mockClear();
  });

  it('lets the user add a third choice', () => {
    const { onChange } = renderComposer();

    fireEvent.click(screen.getByRole('button', { name: 'Add choice' }));
    expect(onChange).toHaveBeenCalledWith([
      { id: 'opt_1', text: '' },
      { id: 'opt_2', text: '' },
      { id: 'opt_3', text: '' },
    ]);
  });

  it('shrinks a photo picked for a choice and puts it on that choice', async () => {
    const { onChange } = renderComposer();

    fireEvent.click(
      screen.getByRole('button', { name: 'Add a photo to choice 2' })
    );
    fireEvent.change(screen.getByTestId('poll-image-input'), {
      target: { files: [new File(['x'], 'cat.png', { type: 'image/png' })] },
    });

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith([
        { id: 'opt_1', text: '' },
        { id: 'opt_2', text: '', image: { src: 'SHRUNK' } },
      ])
    );
    expect(compressImage).toHaveBeenCalledWith(
      expect.any(File),
      POLL_IMAGE_QUALITY,
      POLL_IMAGE_MAX_SIDE,
      POLL_IMAGE_MAX_SIDE
    );
  });

  it('turns away a file that is not a photo', async () => {
    const { onChange } = renderComposer();

    fireEvent.click(
      screen.getByRole('button', { name: 'Add a photo to choice 1' })
    );
    fireEvent.change(screen.getByTestId('poll-image-input'), {
      target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] },
    });

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith('Choose a photo for this choice')
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('removes a photo from a choice', () => {
    const { onChange } = renderComposer({
      options: [
        { id: 'opt_1', text: 'Cat', image: { src: 'SHRUNK' } },
        { id: 'opt_2', text: 'Dog' },
      ],
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Remove the photo from choice 1' })
    );
    expect(onChange).toHaveBeenCalledWith([
      { id: 'opt_1', text: 'Cat' },
      { id: 'opt_2', text: 'Dog' },
    ]);
  });
});

describe('PollComposer poll length', () => {
  const NOW = new Date(2026, 9, 1, 12, 3).getTime();
  const HOUR = 60 * 60_000;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts with no end and sets one from a quick length', async () => {
    const onEndsAtChange = vi.fn();
    renderComposer({ onEndsAtChange });

    expect(screen.getByTestId('poll-length')).toHaveTextContent('No end');
    fireEvent.click(screen.getByTestId('poll-length'));
    fireEvent.click(await screen.findByRole('button', { name: '3 days' }));
    expect(screen.getByRole('button', { name: '3 days' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));

    expect(onEndsAtChange).toHaveBeenCalledWith(
      new Date(2026, 9, 4, 12, 5).getTime()
    );
  });

  it('turns the hour wheel with the keyboard', async () => {
    const onEndsAtChange = vi.fn();
    renderComposer({ onEndsAtChange });

    fireEvent.click(screen.getByTestId('poll-length'));
    const hours = await screen.findByRole('listbox', { name: 'Hour' });
    act(() => {
      hours.focus();
    });
    fireEvent.keyDown(hours, { key: 'ArrowDown' });
    fireEvent.keyDown(hours, { key: 'ArrowDown' });
    expect(screen.getByTestId('poll-end-summary')).toHaveTextContent('Ends');
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));

    // A day from now, two hours later on the wheel.
    expect(onEndsAtChange).toHaveBeenCalledWith(
      new Date(2026, 9, 2, 12, 5).getTime() + 2 * HOUR
    );
  });

  it('pulls a time that has already passed back to the soonest allowed', async () => {
    const onEndsAtChange = vi.fn();
    renderComposer({ onEndsAtChange });

    fireEvent.click(screen.getByTestId('poll-length'));
    const days = await screen.findByRole('listbox', { name: 'Day' });
    fireEvent.keyDown(days, { key: 'Home' });
    const hours = screen.getByRole('listbox', { name: 'Hour' });
    fireEvent.keyDown(hours, { key: 'Home' });
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));

    expect(onEndsAtChange).toHaveBeenCalledWith(
      new Date(2026, 9, 1, 12, 10).getTime()
    );
  });

  it('clears the end with No end', async () => {
    const onEndsAtChange = vi.fn();
    renderComposer({
      onEndsAtChange,
      endsAt: new Date(2026, 9, 2, 9, 0).getTime(),
    });

    expect(screen.getByTestId('poll-length')).not.toHaveTextContent('No end');
    fireEvent.click(screen.getByTestId('poll-length'));
    fireEvent.click(await screen.findByRole('button', { name: 'No end' }));
    expect(onEndsAtChange).toHaveBeenCalledWith(null);
  });
});

describe('PollComposer who can vote and results', () => {
  const fetchMock = vi.fn();
  const group = (groupId: number, groupName: string, memberCount = 10) => ({
    groupId,
    groupName,
    memberCount,
    isOpen: true,
    ownerPrimaryName: '',
  });

  beforeEach(() => {
    resetPollEligibilityCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function answerGroups(groups: unknown[]) {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/groups/member/QAlice') {
        return new Response(JSON.stringify(groups));
      }
      if (url === '/addresses/QAlice') {
        return new Response(JSON.stringify({ level: 4 }));
      }
      return new Response('{}', { status: 404 });
    });
  }

  it('lets anyone vote and counts votes until told otherwise', () => {
    renderComposer({
      onVoterRulesChange: vi.fn(),
      onWeightingChange: vi.fn(),
    });
    expect(screen.getByTestId('poll-group-picker')).toHaveTextContent('Anyone');
    expect(screen.getByTestId('poll-level-picker')).toHaveTextContent(
      'Any level'
    );
    expect(screen.getByRole('radio', { name: 'Votes' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('limits voting to one of your groups', async () => {
    answerGroups([
      group(9, 'Torq Fans', 1200),
      group(4, 'Qortal Devs', 30),
      { ...group(5, 'Closed club', 1), isOpen: false },
    ]);
    const onVoterRulesChange = vi.fn();
    renderComposer({ onVoterRulesChange });

    fireEvent.click(screen.getByTestId('poll-group-picker'));
    const devs = await screen.findByRole('option', { name: /Qortal Devs/ });
    expect(screen.getByRole('option', { name: /Torq Fans/ })).toHaveTextContent(
      '1,200 members'
    );
    // A public group says nothing more than its members.
    expect(devs).not.toHaveTextContent('Private');
    // Five groups or fewer need no search.
    expect(screen.queryByPlaceholderText('Search your groups')).toBeNull();

    fireEvent.click(devs);
    expect(onVoterRulesChange).toHaveBeenCalledWith({
      groupId: 4,
      groupName: 'Qortal Devs',
    });
  });

  it('offers your private groups too, marked as private', async () => {
    answerGroups([
      group(4, 'Qortal Devs', 30),
      { ...group(5, 'Closed club', 1), isOpen: false },
    ]);
    const onVoterRulesChange = vi.fn();
    renderComposer({ onVoterRulesChange });

    fireEvent.click(screen.getByTestId('poll-group-picker'));
    const closed = await screen.findByRole('option', { name: /Closed club/ });
    expect(closed).toHaveTextContent('Private group · 1 member');

    fireEvent.click(closed);
    expect(onVoterRulesChange).toHaveBeenCalledWith({
      groupId: 5,
      groupName: 'Closed club',
    });
  });

  it('adds a search field once you are in more than five groups', async () => {
    answerGroups(
      ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map(
        (name, index) => group(index + 1, name)
      )
    );
    const onVoterRulesChange = vi.fn();
    renderComposer({ onVoterRulesChange });

    fireEvent.click(screen.getByTestId('poll-group-picker'));
    const search = await screen.findByPlaceholderText('Search your groups');
    fireEvent.change(search, { target: { value: 'fox' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onVoterRulesChange).toHaveBeenCalledWith({
      groupId: 6,
      groupName: 'Foxtrot',
    });
  });

  it('sets a lowest level and keeps the group', async () => {
    answerGroups([]);
    const onVoterRulesChange = vi.fn();
    renderComposer({
      voterRules: { groupId: 4, groupName: 'Qortal Devs' },
      onVoterRulesChange,
    });

    expect(screen.getByTestId('poll-group-picker')).toHaveTextContent(
      'Qortal Devs'
    );
    fireEvent.click(screen.getByTestId('poll-level-picker'));
    expect(await screen.findByText("You're Level 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Level 3+' }));
    expect(onVoterRulesChange).toHaveBeenCalledWith({
      groupId: 4,
      groupName: 'Qortal Devs',
      minLevel: 3,
    });
  });

  it('switches the results to minter weight', () => {
    const onWeightingChange = vi.fn();
    renderComposer({ onWeightingChange });
    fireEvent.click(screen.getByRole('radio', { name: 'Minter weight' }));
    expect(onWeightingChange).toHaveBeenCalledWith('minting');
  });

  it('keeps the rules of a published poll', () => {
    renderComposer({
      voterRules: { minLevel: 3 },
      onVoterRulesChange: vi.fn(),
      weighting: 'minting',
      onWeightingChange: vi.fn(),
      rulesLocked: true,
    });
    expect(screen.getByTestId('poll-level-picker')).toBeDisabled();
    expect(screen.getByTestId('poll-group-picker')).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Votes' })).toBeDisabled();
    expect(
      screen.getByText('Voting rules stay as they were published.')
    ).toBeInTheDocument();
  });
});
