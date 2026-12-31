import { describe, expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { editHistoryEnabledAtom } from '../../state/global/settings';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { EditHistoryButton } from '../../components/EditHistoryButton';

function renderMark(enabled: boolean, onPostClick = () => {}) {
  const store = createTestStore([[editHistoryEnabledAtom, enabled]]);
  return render(
    <ThemeProvider theme={createTheme()}>
      {jotaiWrapper(store)({
        children: (
          <div onClick={onPostClick} onPointerDown={onPostClick}>
            <EditHistoryButton
              created={1_000}
              updated={50_000}
              name="alice"
              identifier="POST_1"
              text="The post as it is now"
            />
          </div>
        ),
      })}
    </ThemeProvider>
  );
}

describe('EditHistoryButton', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem('torq-edit-history-enabled');
  });

  it('stays hidden while edit history is off', () => {
    renderMark(false);
    expect(screen.queryByRole('button', { name: 'Edited' })).not.toBeInTheDocument();
  });

  it('opens the history without opening the post', async () => {
    const onPostClick = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => [] }))
    );
    renderMark(true, onPostClick);

    const button = screen.getByRole('button', { name: 'Edited' });
    fireEvent.pointerDown(button);
    fireEvent.click(button);

    expect(onPostClick).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Edit history' })).toBeInTheDocument();
    expect(screen.getByText('The post as it is now')).toBeInTheDocument();
    expect(
      screen.queryByText("The earlier copy isn't available from Qortal.")
    ).not.toBeInTheDocument();
    const message = screen.getByText('The post as it is now');
    expect(fireEvent.pointerDown(message)).toBe(true);
    expect(fireEvent.mouseDown(message)).toBe(true);
    await waitFor(() => {
      expect(screen.queryByText('Looking for earlier versions')).not.toBeInTheDocument();
    });
  });
});