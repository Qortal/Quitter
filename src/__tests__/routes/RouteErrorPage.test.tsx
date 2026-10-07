import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';

vi.mock('../../utils/staleChunks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/staleChunks')>()),
  reloadTorq: vi.fn(),
}));

import { RouteErrorPage } from '../../routes/RouteErrorPage';
import { reloadTorq } from '../../utils/staleChunks';

function Boom(): never {
  throw new Error('route exploded');
}

describe('RouteErrorPage', () => {
  it("reloads through reloadTorq, which keeps Hub's theme", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const router = createMemoryRouter(
      [{ path: '/', element: <Boom />, errorElement: <RouteErrorPage /> }],
      { initialEntries: ['/'] }
    );
    render(<RouterProvider router={router} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Torq hit a problem');
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reloadTorq).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
