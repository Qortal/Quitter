import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

// Stable, like the real hook: a new function each render would refetch
// forever.
const fetchFollowed = vi.hoisted(() => async () => [] as string[]);

vi.mock('../../hooks/useFollowingListDB', () => ({
  useFollowedNamesDB: () => fetchFollowed,
}));

vi.mock('../../hooks/useMentionSearch', () => ({
  useMentionSearch: () => ({
    suggestions: [],
    isSearching: false,
    search: vi.fn(),
    reset: vi.fn(),
  }),
}));

import {
  RevTextTool,
  type RevTextDraft,
} from '../../components/revs/RevTextTool';

const draft: RevTextDraft = {
  text: 'Sunset',
  style: 'classic',
  color: '#ffffff',
  background: 'none',
  align: 'center',
  size: 90,
};

// A photo that is orange in its top half and teal below.
function photoCanvas() {
  return {
    width: 540,
    height: 960,
    getContext: () => ({
      getImageData: (_left: number, top: number, w: number, h: number) => ({
        data: Uint8ClampedArray.from(
          Array.from({ length: w * h }, () =>
            top < 480 ? [255, 140, 0, 255] : [0, 128, 128, 255]
          ).flat()
        ),
      }),
    }),
  } as unknown as HTMLCanvasElement;
}

function renderTool(initial: RevTextDraft = draft) {
  const onDone = vi.fn();
  const onPicking = vi.fn();
  const stageArea = document.createElement('div');
  const plane = document.createElement('div');
  plane.setAttribute('data-rev-stage', '');
  plane.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 108, height: 192 }) as DOMRect;
  stageArea.append(plane);
  const stageAreaRef = createRef<HTMLElement>() as { current: HTMLElement };
  stageAreaRef.current = stageArea;
  const loadComposite = vi.fn(async () => photoCanvas());
  render(
    <ThemeProvider theme={createTheme()}>
      <RevTextTool
        initial={initial}
        stageScale={0.1}
        onDone={onDone}
        stageAreaRef={stageAreaRef}
        loadComposite={loadComposite}
        onPicking={onPicking}
      />
    </ThemeProvider>
  );
  return { onDone, onPicking, loadComposite };
}

describe('RevTextTool colours', () => {
  it('colours a background behind the words, keeping them readable', () => {
    const { onDone } = renderTool();
    fireEvent.click(screen.getByRole('button', { name: 'Background' }));
    expect(
      screen.getByRole('group', { name: 'Background colour' })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Background #fff36b' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({
        background: 'solid',
        backgroundColor: '#fff36b',
        color: '#111111',
      })
    );
  });

  it('takes the background away again', () => {
    const { onDone } = renderTool({
      ...draft,
      background: 'solid',
      backgroundColor: '#1d9bf0',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Background' }));
    fireEvent.click(screen.getByRole('button', { name: 'No background' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({ background: 'none' })
    );
  });

  it('turns the highlight on from the text colour, then colours it', () => {
    const { onDone } = renderTool({ ...draft, color: '#7856ff' });
    fireEvent.click(
      screen.getByRole('button', { name: 'Change text highlight' })
    );
    // The swatches now colour the highlight.
    expect(screen.getByRole('button', { name: 'Background' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({
        background: 'solid',
        backgroundColor: '#7856ff',
        color: '#ffffff',
      })
    );
  });

  it('picks a background colour off the photo', async () => {
    const { onDone, onPicking, loadComposite } = renderTool();
    fireEvent.click(screen.getByRole('button', { name: 'Background' }));
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Pick a colour from the photo' })
      );
    });
    expect(loadComposite).toHaveBeenCalled();
    expect(onPicking).toHaveBeenLastCalledWith(true);

    const picker = screen.getByTestId('rev-color-picker');
    picker.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 108, height: 192 }) as DOMRect;
    // Touch the lower half of the photo, then drag up into the top half.
    fireEvent.pointerDown(picker, { pointerId: 3, clientX: 50, clientY: 150 });
    expect(
      screen.getByRole('img', { name: 'Colour #008080' })
    ).toBeInTheDocument();
    fireEvent.pointerMove(picker, { pointerId: 3, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(picker, { pointerId: 3, clientX: 50, clientY: 20 });

    expect(screen.queryByTestId('rev-color-picker')).toBeNull();
    expect(onPicking).toHaveBeenLastCalledWith(false);
    expect(
      screen.getByRole('button', { name: 'Picked colour #ff8c00' })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({
        background: 'solid',
        backgroundColor: '#ff8c00',
      })
    );
  });

  it('can put the picker away without changing anything', async () => {
    const { onDone, onPicking } = renderTool();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Pick a colour from the photo' })
      );
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('rev-color-picker')).toBeNull();
    expect(onPicking).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith(draft);
  });
});

describe('RevTextTool Escape', () => {
  it('keeps the words, as Done does', () => {
    const { onDone } = renderTool();
    fireEvent.change(screen.getByLabelText('Rev text'), {
      target: { value: 'Sunset again' },
    });
    fireEvent.keyDown(screen.getByLabelText('Rev text'), { key: 'Escape' });
    expect(onDone).toHaveBeenCalledWith({ ...draft, text: 'Sunset again' });
  });

  it('puts a colour being picked away first', async () => {
    const { onDone, onPicking } = renderTool();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Pick a colour from the photo' })
      );
    });
    fireEvent.keyDown(screen.getByTestId('rev-color-picker'), {
      key: 'Escape',
    });
    expect(screen.queryByTestId('rev-color-picker')).toBeNull();
    expect(onPicking).toHaveBeenLastCalledWith(false);
    expect(onDone).not.toHaveBeenCalled();
  });
});
