import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MentionAutocomplete } from '../../components/MentionAutocomplete';
import { NAME_CANCEL_MARK } from '../../utils/mentionSearch';

function renderMentions(
  props?: Partial<ComponentProps<typeof MentionAutocomplete>>
) {
  const onSelect = vi.fn();
  render(
    <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
      <MentionAutocomplete
        query="Qortal"
        suggestions={['Qortal', 'Qortal Justin', 'QortalHub']}
        followedNames={['Qortal Justin']}
        selectedIndex={1}
        isSearching={false}
        top={80}
        left={40}
        onSelect={onSelect}
        onHoverIndex={vi.fn()}
        {...props}
      />
    </ThemeProvider>
  );
  return { onSelect };
}

describe('MentionAutocomplete', () => {
  it('renders a themed list with avatars, highlight, and followed badge', () => {
    renderMentions();

    expect(screen.getByRole('listbox', { name: 'Mention suggestions' })).toBeInTheDocument();
    expect(screen.getByText('Mention someone')).toBeInTheDocument();
    expect(screen.getAllByText('@Qortal').length).toBeGreaterThan(0);
    expect(screen.getByText('Following')).toBeInTheDocument();
    expect(screen.getByAltText('Qortal Justin avatar')).toHaveAttribute(
      'src',
      '/arbitrary/THUMBNAIL/Qortal%20Justin/qortal_avatar?async=true'
    );
    expect(screen.getByRole('option', { name: /Qortal Justin/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('selects a spaced name on mouse down', () => {
    const { onSelect } = renderMentions();
    fireEvent.mouseDown(screen.getByRole('option', { name: /Qortal Justin/i }));
    expect(onSelect).toHaveBeenCalledWith('Qortal Justin');
  });

  it('crosses out names that contain the Braille blank symbol in red', () => {
    const cancelled = `Qortal${NAME_CANCEL_MARK}Gone`;
    renderMentions({
      query: 'Qortal',
      suggestions: [cancelled],
      followedNames: [],
      selectedIndex: 0,
    });

    const option = screen.getByRole('option', { name: new RegExp(cancelled) });
    expect(option.querySelector('[data-cancelled-name="true"]')).toBeInTheDocument();
  });
});
