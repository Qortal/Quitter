import { describe, expect, it, vi } from 'vitest';
import { lazy, Suspense, useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../utils/staleChunks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/staleChunks')>()),
  reloadTorq: vi.fn(),
}));

vi.mock('../../utils/clipboard', () => ({
  copyToClipboard: vi.fn(async () => {}),
}));

import {
  RenderBoundary,
  withQuietBoundary,
} from '../../components/RenderBoundary';
import { reloadTorq } from '../../utils/staleChunks';
import { copyToClipboard } from '../../utils/clipboard';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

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

  it('offers to reload when an older Torq asks for a part that is gone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(reloadTorq).mockClear();
    // Torq was published again while open: the Revs tab's file is gone.
    const ProfileRevs = lazy(() =>
      Promise.reject(
        new TypeError(
          'Failed to fetch dynamically imported module: http://127.0.0.1:12391/render/APP/testing/assets/ProfileRevs-BPw7pgJ0.js'
        )
      )
    );
    render(
      <RenderBoundary label="Revs couldn't be shown.">
        <Suspense fallback={null}>
          <ProfileRevs />
        </Suspense>
      </RenderBoundary>
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Revs couldn't be shown.");
    expect(alert).toHaveTextContent('Torq was updated while it was open.');
    // Trying the same part again could only fail again.
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reloadTorq).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('says so even where a crash would stay quiet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(reloadTorq).mockClear();
    const RevViewer = lazy(() =>
      Promise.reject(new TypeError('Importing a module script failed.'))
    );
    render(
      <RenderBoundary quiet>
        <Suspense fallback={null}>
          <RevViewer />
        </Suspense>
      </RenderBoundary>
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Torq was updated. Reload to open this.'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reloadTorq).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('lets the quiet notice be dismissed when the parent can close the part', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(reloadTorq).mockClear();
    const dismissed = vi.fn();
    const RevEditor = lazy(() =>
      Promise.reject(new TypeError('Importing a module script failed.'))
    );
    // The parent keeps the boundary and only stops showing the part.
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <RenderBoundary
          quiet
          onDismiss={() => {
            dismissed();
            setOpen(false);
          }}
        >
          {open && (
            <Suspense fallback={null}>
              <RevEditor />
            </Suspense>
          )}
        </RenderBoundary>
      );
    }
    render(<Host />);

    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(dismissed).toHaveBeenCalledTimes(1);
    expect(reloadTorq).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('offers no dismiss without a way to close the part', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const RevViewer = lazy(() =>
      Promise.reject(new TypeError('Importing a module script failed.'))
    );
    render(
      <RenderBoundary quiet>
        <Suspense fallback={null}>
          <RevViewer />
        </Suspense>
      </RenderBoundary>
    );

    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    vi.restoreAllMocks();
  });

  it('tells the parent about every error it catches', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn();
    render(
      <RenderBoundary quiet onError={onError}>
        <Boom />
      </RenderBoundary>
    );
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toHaveProperty('message', 'post exploded');

    const stale = new TypeError('Importing a module script failed.');
    const RevViewer = lazy(() => Promise.reject(stale));
    render(
      <RenderBoundary quiet onError={onError}>
        <Suspense fallback={null}>
          <RevViewer />
        </Suspense>
      </RenderBoundary>
    );
    await screen.findByRole('alert');
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenLastCalledWith(stale);
    vi.restoreAllMocks();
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

  it('lets a part inside a post hide itself, not the post', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Poll = withQuietBoundary(Boom, 'Poll');
    render(
      <article>
        <p>Post text</p>
        <Poll />
      </article>
    );
    expect(screen.getByText('Post text')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(Poll.displayName).toBe('Poll');
    vi.restoreAllMocks();
  });

  it('keeps a trace of every crash, quiet ones too', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    clearErrorLog();
    render(
      <div>
        <RenderBoundary quiet>
          <Boom />
        </RenderBoundary>
        <RenderBoundary label="This post couldn’t be shown.">
          <Boom />
        </RenderBoundary>
      </div>
    );
    expect(getErrorLog().map((entry) => entry.source)).toEqual(
      expect.arrayContaining(['render (quiet)', 'render'])
    );
    expect(getErrorLog()[0].message).toBe('post exploded');
    vi.restoreAllMocks();
  });

  it('copies the details of a crash for a bug report', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(copyToClipboard).mockClear();
    render(
      <RenderBoundary label="This post couldn’t be shown.">
        <Boom />
      </RenderBoundary>
    );

    await userEvent.click(screen.getByRole('button', { name: 'Copy details' }));

    expect(copyToClipboard).toHaveBeenCalledTimes(1);
    expect(vi.mocked(copyToClipboard).mock.calls[0][0]).toContain(
      'This error:\npost exploded'
    );
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
