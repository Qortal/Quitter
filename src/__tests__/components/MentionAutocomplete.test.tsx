import { afterEach, describe, it, expect, vi } from 'vitest';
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

  it('stays on the page so a blurred layout cannot shift it', () => {
    const { container } = render(
      <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
        <div style={{ backdropFilter: 'blur(10px)' }}>
          <MentionAutocomplete
            query="qor"
            suggestions={['Qortal']}
            followedNames={[]}
            selectedIndex={0}
            isSearching={false}
            top={420}
            left={80}
            onSelect={vi.fn()}
            onHoverIndex={vi.fn()}
          />
        </div>
      </ThemeProvider>
    );

    const list = screen.getByRole('listbox', { name: 'Mention suggestions' });
    expect(container.contains(list)).toBe(false);
    expect(list.parentElement).toBe(document.body);
  });

  describe('placement', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const placed = () => {
      const style = getComputedStyle(
        screen.getByRole('listbox', { name: 'Mention suggestions' })
      );
      return {
        top: style.top,
        bottom: style.bottom,
        maxHeight: style.maxHeight,
      };
    };

    it('ends at the window’s edge below a box', () => {
      vi.stubGlobal('innerHeight', 768);
      renderMentions({ top: 500, aboveTop: 450 });

      expect(placed()).toMatchObject({ top: '500px', maxHeight: '256px' });
    });

    it('ends above a phone keyboard', () => {
      vi.stubGlobal('innerHeight', 768);
      vi.stubGlobal('visualViewport', { offsetTop: 0, height: 600 });
      renderMentions({ top: 300, aboveTop: 250 });

      expect(placed()).toMatchObject({ top: '300px', maxHeight: '288px' });
    });

    it('opens over the box when the keyboard leaves no room under it', () => {
      vi.stubGlobal('innerHeight', 768);
      vi.stubGlobal('visualViewport', { offsetTop: 0, height: 450 });
      renderMentions({ top: 300, aboveTop: 250 });

      expect(placed()).toMatchObject({
        bottom: '524px',
        maxHeight: '232px',
      });
    });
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
