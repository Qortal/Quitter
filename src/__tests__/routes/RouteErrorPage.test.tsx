import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';

vi.mock('../../utils/staleChunks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/staleChunks')>()),
  reloadTorq: vi.fn(),
}));

vi.mock('../../utils/clipboard', () => ({
  copyToClipboard: vi.fn(async () => {}),
}));

import { RouteErrorPage } from '../../routes/RouteErrorPage';
import { reloadTorq } from '../../utils/staleChunks';
import { copyToClipboard } from '../../utils/clipboard';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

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

  it('keeps the error and copies its details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    clearErrorLog();
    const router = createMemoryRouter(
      [{ path: '/', element: <Boom />, errorElement: <RouteErrorPage /> }],
      { initialEntries: ['/'] }
    );
    render(<RouterProvider router={router} />);

    expect(getErrorLog()).toEqual([
      expect.objectContaining({ source: 'route', message: 'route exploded' }),
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Copy details' }));
    expect(vi.mocked(copyToClipboard).mock.calls[0][0]).toContain(
      'This error:\nroute exploded'
    );
    vi.restoreAllMocks();
  });
});
