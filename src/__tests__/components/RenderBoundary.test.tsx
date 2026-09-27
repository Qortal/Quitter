import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RenderBoundary } from '../../components/RenderBoundary';

function Boom(): never {
  throw new Error('post exploded');
}

describe('RenderBoundary', () => {
  it('keeps a crashed section from taking down the rest of the page', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <div>
        <RenderBoundary label="This post couldn’t be shown.">
          <Boom />
        </RenderBoundary>
        <p>Feed stays up</p>
      </div>
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This post couldn’t be shown.'
    );
    expect(screen.getByText('Feed stays up')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    spy.mockRestore();
  });

  it('hides optional chrome that crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <RenderBoundary quiet>
        <Boom />
      </RenderBoundary>
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
