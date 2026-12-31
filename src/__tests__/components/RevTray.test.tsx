import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { RevTray } from '../../components/revs/RevTray';
import {
  preloadRevEditor,
  preloadRevViewer,
} from '../../components/revs/revChunks';
import {
  revEditorOpenAtom,
  revSeenAtom,
  revTrayEntriesAtom,
  revViewerAtom,
  type RevTrayEntry,
} from '../../state/global/revs';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { draftRev } from '../../test/revEditor';
import { qortalAvatarUrl } from '../../utils/mentionSearch';
import {
  clearRevDraft,
  getRevDraftSummary,
  loadRevDraftSummary,
  resetRevDraftsForTests,
  saveRevDraft,
} from '../../utils/revDrafts';

vi.mock('../../components/revs/revChunks', () => ({
  preloadRevEditor: vi.fn(),
  preloadRevViewer: vi.fn(),
}));

// The tray asks whether you have a draft. Asked before each test, the answer
// is known already and never lands after the test is over.
beforeEach(async () => {
  await resetRevDraftsForTests();
  await loadRevDraftSummary('alice');
});

const rev = (name: string, identifier: string, created: number) => ({
  name,
  identifier,
  created,
});

function entry(
  name: string,
  overrides: Partial<RevTrayEntry> = {}
): RevTrayEntry {
  return {
    name,
    revs: [rev(name, `${name}-1`, 100)],
    newestAt: 100,
    followed: false,
    own: false,
    ...overrides,
  };
}

function renderTray(
  entries: RevTrayEntry[] = [],
  seen: Record<string, number> = {}
) {
  return renderTrayAs('alice', entries, seen).store;
}

function renderTrayAs(
  name: string,
  entries: RevTrayEntry[] = [],
  seen: Record<string, number> = {}
) {
  const store = createTestStore([
    [revEditorOpenAtom, false],
    [revTrayEntriesAtom, entries],
    [revSeenAtom, seen],
  ]);
  const Wrapper = jotaiWrapper(store);
  const ui = (who: string) => (
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <RevTray name={who} />
      </ThemeProvider>
    </Wrapper>
  );
  const view = render(ui(name));
  return { store, switchTo: (who: string) => view.rerender(ui(who)) };
}

/** A draft kept on this device; only its small record, as the tray reads. */
function keepDraft(name: string, count: number) {
  return saveRevDraft({
    name,
    revs: Array.from({ length: count }, (_, index) => draftRev(`r${index}`)),
    active: 0,
    updatedAt: 1,
  });
}

describe('RevTray', () => {
  it('starts with your avatar and a +', () => {
    renderTray();
    const own = screen.getByRole('button', { name: 'Add to your Revs' });
    expect(own.querySelector('img')).toHaveAttribute(
      'src',
      expect.stringContaining(qortalAvatarUrl('alice'))
    );
    expect(own).not.toHaveAttribute('data-rev-ring');
    expect(screen.getByRole('button', { name: 'New Rev' })).toBeInTheDocument();
  });

  it('opens the Rev editor from the +, and from your avatar before you post', () => {
    const store = renderTray();
    fireEvent.click(screen.getByRole('button', { name: 'New Rev' }));
    expect(store.get(revEditorOpenAtom)).toBe(true);

    store.set(revEditorOpenAtom, false);
    fireEvent.click(screen.getByRole('button', { name: 'Add to your Revs' }));
    expect(store.get(revEditorOpenAtom)).toBe(true);
  });

  it('plays your own Revs from your avatar once you have some', () => {
    const store = renderTray([entry('alice', { own: true })]);
    const own = screen.getByRole('button', { name: 'Your Revs' });
    expect(own).toHaveAttribute('data-rev-ring', 'new');

    fireEvent.click(own);
    expect(store.get(revViewerAtom)?.people.map((p) => p.name)).toEqual([
      'alice',
    ]);
    expect(store.get(revEditorOpenAtom)).toBe(false);
  });

  it('lines people up unwatched first, then followed, then newest', () => {
    renderTray(
      [
        entry('old', { newestAt: 1, revs: [rev('old', 'o1', 1)] }),
        entry('watched', { newestAt: 300, revs: [rev('watched', 'w1', 300)] }),
        entry('friend', {
          followed: true,
          newestAt: 50,
          revs: [rev('friend', 'f1', 50)],
        }),
      ],
      { w1: Date.now() }
    );
    const people = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'))
      .filter((label) => label?.includes("'s Revs"));
    expect(people).toEqual([
      "friend's Revs, new",
      "old's Revs, new",
      "watched's Revs",
    ]);
    expect(
      screen.getByRole('button', { name: "watched's Revs" })
    ).toHaveAttribute('data-rev-ring', 'seen');
  });

  it('plays from the person tapped and carries on along the row', () => {
    const store = renderTray([
      entry('bob', { newestAt: 200 }),
      entry('carol', { newestAt: 100 }),
    ]);
    fireEvent.click(screen.getByRole('button', { name: "carol's Revs, new" }));
    const request = store.get(revViewerAtom);
    expect(request?.startName).toBe('carol');
    expect(request?.people.map((person) => person.name)).toEqual([
      'bob',
      'carol',
    ]);
  });

  it('grows the viewer out of the bubble tapped', () => {
    const store = renderTray([entry('alice', { own: true }), entry('bob')]);
    const box = (left: number) =>
      ({ left, top: 10, width: 38, height: 38 }) as DOMRect;

    const bob = screen.getByRole('button', { name: "bob's Revs, new" });
    vi.spyOn(bob, 'getBoundingClientRect').mockReturnValue(box(100));
    fireEvent.click(bob);
    expect(store.get(revViewerAtom)?.origin).toEqual({ x: 119, y: 29 });

    const own = screen.getByRole('button', { name: 'Your Revs' });
    vi.spyOn(own, 'getBoundingClientRect').mockReturnValue(box(4));
    fireEvent.click(own);
    expect(store.get(revViewerAtom)?.origin).toEqual({ x: 23, y: 29 });
  });

  it('starts loading the viewer or editor as a finger lands', () => {
    renderTray([entry('bob')]);
    vi.mocked(preloadRevViewer).mockClear();
    vi.mocked(preloadRevEditor).mockClear();

    fireEvent.pointerDown(
      screen.getByRole('button', { name: "bob's Revs, new" })
    );
    expect(preloadRevViewer).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(screen.getByRole('button', { name: 'New Rev' }));
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Add to your Revs' })
    );
    expect(preloadRevEditor).toHaveBeenCalledTimes(2);
    expect(preloadRevViewer).toHaveBeenCalledTimes(1);
  });

  it('pops the bubbles in one after another, and only once', () => {
    const store = renderTray([
      entry('bob', { newestAt: 200 }),
      entry('carol', { newestAt: 100 }),
    ]);
    const person = (name: string) =>
      screen.getByRole('button', { name }).parentElement!;

    expect(person('Add to your Revs')).toHaveAttribute('data-pop');
    expect(person("bob's Revs, new").style.animationDelay).toBe('45ms');
    expect(person("carol's Revs, new").style.animationDelay).toBe('90ms');

    // Once bob has popped in, moving along the row does not pop him again.
    // jsdom has no AnimationEvent, so React listens for the WebKit name.
    fireEvent(
      person("bob's Revs, new"),
      new Event('webkitAnimationEnd', { bubbles: true })
    );
    act(() => store.set(revSeenAtom, { 'bob-1': Date.now() }));
    expect(person("bob's Revs")).not.toHaveAttribute('data-pop');
    expect(person("carol's Revs, new")).toHaveAttribute('data-pop');
  });

  it('keeps its order while Revs play, and moves watched people after', () => {
    const store = renderTray([
      entry('ann', { newestAt: 300 }),
      entry('bob', { newestAt: 200 }),
    ]);
    const order = () =>
      Array.from(document.querySelectorAll('[data-rev-bubble]')).map((bubble) =>
        bubble.getAttribute('data-rev-bubble')
      );
    expect(order()).toEqual(['alice', 'ann', 'bob']);

    act(() => {
      store.set(revViewerAtom, { people: [], startName: 'ann' });
    });
    // Watching ann would send her after bob, but not while playing.
    act(() => {
      store.set(revSeenAtom, { 'ann-1': 1 });
    });
    expect(order()).toEqual(['alice', 'ann', 'bob']);
    expect(screen.getByRole('button', { name: "ann's Revs" })).toHaveAttribute(
      'data-rev-ring',
      'seen'
    );

    act(() => {
      store.set(revViewerAtom, null);
    });
    expect(order()).toEqual(['alice', 'bob', 'ann']);
  });
});

describe('RevTray draft pill', () => {
  it('shows no pill without a draft', async () => {
    renderTray();
    expect(getRevDraftSummary('alice')).toBeNull();
    expect(screen.queryByTestId('rev-tray-draft')).toBeNull();
    expect(screen.getByRole('button', { name: 'New Rev' })).toBeInTheDocument();
  });

  it('shows a Draft pill on your bubble that opens the draft, as the + does', async () => {
    await keepDraft('alice', 1);
    const store = renderTray();
    const pill = await screen.findByRole('button', { name: 'Open your draft' });
    expect(pill).toHaveTextContent('Draft');
    // It sits with the + on your own bubble.
    expect(pill.parentElement).toBe(
      screen.getByTestId('rev-tray-own').parentElement
    );

    fireEvent.pointerDown(pill);
    expect(preloadRevEditor).toHaveBeenCalled();
    fireEvent.click(pill);
    expect(store.get(revEditorOpenAtom)).toBe(true);

    store.set(revEditorOpenAtom, false);
    fireEvent.click(
      screen.getByRole('button', { name: 'New Rev (opens your draft)' })
    );
    expect(store.get(revEditorOpenAtom)).toBe(true);
  });

  it('keeps the pill off the middle of your avatar, which still plays your Revs', async () => {
    await keepDraft('alice', 2);
    const store = renderTray([entry('alice', { own: true })]);
    const pill = await screen.findByRole('button', {
      name: 'Open your draft of 2 Revs',
    });
    // A tab at the top right: from 6px above the bubble to 8px into it, so
    // the middle of the 46px avatar (23px down) is clear of it.
    expect(pill).toHaveStyle({ top: '-6px', right: '-9px', height: '14px' });

    fireEvent.click(screen.getByRole('button', { name: 'Your Revs' }));
    expect(store.get(revViewerAtom)?.people.map((p) => p.name)).toEqual([
      'alice',
    ]);
    expect(store.get(revEditorOpenAtom)).toBe(false);
  });

  it('says how many Revs a draft holds', async () => {
    await keepDraft('alice', 3);
    renderTray();
    expect(
      await screen.findByRole('button', { name: 'Open your draft of 3 Revs' })
    ).toBeInTheDocument();
  });

  it("shows the signed-in name's draft", async () => {
    await keepDraft('bob', 2);
    const { switchTo } = renderTrayAs('alice');
    expect(screen.queryByTestId('rev-tray-draft')).toBeNull();

    switchTo('bob');
    expect(
      await screen.findByRole('button', { name: 'Open your draft of 2 Revs' })
    ).toBeInTheDocument();

    switchTo('alice');
    expect(screen.queryByTestId('rev-tray-draft')).toBeNull();
  });

  it('goes once the draft is posted or thrown away', async () => {
    await keepDraft('alice', 1);
    renderTray();
    await screen.findByRole('button', { name: 'Open your draft' });

    await act(() => clearRevDraft('alice'));
    expect(screen.queryByTestId('rev-tray-draft')).toBeNull();
    expect(screen.getByRole('button', { name: 'New Rev' })).toBeInTheDocument();
  });
});
