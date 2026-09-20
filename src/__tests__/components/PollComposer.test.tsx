import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { PollComposer } from '../../components/PollComposer';
import { createEmptyPollDraft } from '../../utils/polls';

describe('PollComposer', () => {
  it('lets the user add a third choice', () => {
    const onChange = vi.fn();
    render(
      <ThemeProvider theme={createTheme()}>
        <PollComposer options={createEmptyPollDraft()} onChange={onChange} />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add choice' }));
    expect(onChange).toHaveBeenCalledWith([
      { id: 'opt_1', text: '' },
      { id: 'opt_2', text: '' },
      { id: 'opt_3', text: '' },
    ]);
  });
});
