import { Suspense, startTransition, useState, type ComponentType } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { lazyPart } from '../../utils/lazyPart';

function Greeting({ name }: { name: string }) {
  return <p>Hello {name}</p>;
}

const greetingModule = { Greeting };

function renderPart(Part: ComponentType<{ name: string }>) {
  return render(
    <Suspense fallback={<p>Waiting</p>}>
      <Part name="Ann" />
    </Suspense>
  );
}

describe('lazyPart', () => {
  it('loads its file the first time it is shown', async () => {
    const load = vi.fn(async () => greetingModule);
    const part = lazyPart(load, (module) => module.Greeting);

    expect(load).not.toHaveBeenCalled();
    renderPart(part.Part);
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(await screen.findByText('Hello Ann')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
    expect(part.isLoaded()).toBe(true);
  });

  it('shows at once, with no fallback, once preloaded', async () => {
    const load = vi.fn(async () => greetingModule);
    const part = lazyPart(load, (module) => module.Greeting);

    part.preload();
    part.preload();
    await vi.waitFor(() => expect(part.isLoaded()).toBe(true));

    renderPart(part.Part);
    expect(screen.queryByText('Waiting')).toBeNull();
    expect(screen.getByText('Hello Ann')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps a failed early load quiet and tries again when shown', async () => {
    const load = vi
      .fn<() => Promise<typeof greetingModule>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(greetingModule);
    const part = lazyPart(load, (module) => module.Greeting);

    part.preload();
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(part.isLoaded()).toBe(false);

    renderPart(part.Part);
    expect(await screen.findByText('Hello Ann')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('leaves what was on screen while it loads in a transition', async () => {
    let finish!: (module: typeof greetingModule) => void;
    const part = lazyPart(
      () =>
        new Promise<typeof greetingModule>((resolve) => {
          finish = resolve;
        }),
      (module) => module.Greeting
    );
    let open!: () => void;
    // As SocialApp's page slot: one boundary that is always there.
    function Shell() {
      const [shown, setShown] = useState(false);
      open = () => startTransition(() => setShown(true));
      return (
        <Suspense fallback={<p>Waiting</p>}>
          {shown ? <part.Part name="Ann" /> : <p>Home</p>}
        </Suspense>
      );
    }
    render(<Shell />);

    act(() => open());
    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(screen.queryByText('Waiting')).toBeNull();

    await act(async () => finish(greetingModule));
    expect(await screen.findByText('Hello Ann')).toBeInTheDocument();
    expect(screen.queryByText('Home')).toBeNull();
  });
});
