import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'Qalice' } }),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

import { MediaEmbedCard } from '../../components/MediaEmbedCard';

function header(kicker?: string) {
  render(
    <ThemeProvider theme={createTheme()}>
      <MediaEmbedCard
        testId="card"
        brand="Bookie"
        brandIcon={null}
        accent="#16A34A"
        kicker={kicker}
      />
    </ThemeProvider>
  );
  return getComputedStyle(screen.getByText('Bookie'));
}

describe('MediaEmbedCard header', () => {
  it('keeps the app name whole and cuts the words after it', () => {
    const name = header('Sports book & prediction market making');
    expect(name.whiteSpace).toBe('nowrap');
    expect(name.flexShrink).toBe('0');
    expect(name.maxWidth).toBe('70%');
  });

  it('lets a very long name shorten when it stands alone', () => {
    const name = header();
    expect(name.whiteSpace).toBe('nowrap');
    expect(name.flexShrink).toBe('1');
  });
});
