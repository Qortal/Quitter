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
  useGlobal: () => ({ auth: { name: 'alice' } }),
}));

const compressImage = vi.hoisted(() => vi.fn(async (file: Blob) => file));
vi.mock('../../utils/postQdn', () => ({
  compressImage,
  fileToBase64: vi.fn(async () => 'SHRUNK'),
}));

import { PollComposer } from '../../components/PollComposer';
import { POLL_IMAGE_MAX_SIDE, POLL_IMAGE_QUALITY } from '../../constants/polls';
import { createEmptyPollDraft } from '../../utils/polls';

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
