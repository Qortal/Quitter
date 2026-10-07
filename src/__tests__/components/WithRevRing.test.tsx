import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Avatar } from '@mui/material';
import { Provider, createStore } from 'jotai';
import { QortalAvatar } from '../../components/QortalAvatar';
import { WithRevRing } from '../../components/WithRevRing';
import {
  addOwnPendingRevsAtom,
  revSeenAtom,
  revViewerAtom,
} from '../../state/global/revs';
import { revsHiddenAtom } from '../../state/global/settings';

function renderAvatars() {
  const store = createStore();
  store.set(revSeenAtom, {});
  render(
    <Provider store={store}>
      <QortalAvatar name="me" data-testid="qortal" />
      <QortalAvatar name="me" revRing={false} data-testid="plain" />
      <WithRevRing name="me">
        <Avatar data-testid="wrapped">M</Avatar>
      </WithRevRing>
      <QortalAvatar name="ann" data-testid="other" />
    </Provider>
  );
  return store;
}

describe('Rev rings on avatars', () => {
  it('ring everyone’s avatar the moment they post a Rev', () => {
    const store = renderAvatars();
    expect(screen.getByTestId('qortal')).not.toHaveAttribute('data-rev-ring');

    act(() => {
      store.set(addOwnPendingRevsAtom, [
        { name: 'me', identifier: 'me-1', created: 1 },
      ]);
    });
    expect(screen.getByTestId('qortal')).toHaveAttribute(
      'data-rev-ring',
      'new'
    );
    expect(screen.getByTestId('wrapped')).toHaveAttribute(
      'data-rev-ring',
      'new'
    );
    expect(screen.getByTestId('plain')).not.toHaveAttribute('data-rev-ring');
    expect(screen.getByTestId('other')).not.toHaveAttribute('data-rev-ring');

    // Watched: still ringed, but quieter.
    act(() => {
      store.set(revSeenAtom, { 'me-1': 2 });
    });
    expect(screen.getByTestId('qortal')).toHaveAttribute(
      'data-rev-ring',
      'seen'
    );
  });

  it('shows no rings while Revs are hidden', () => {
    const store = renderAvatars();
    act(() => {
      store.set(revsHiddenAtom, true);
      store.set(addOwnPendingRevsAtom, [
        { name: 'me', identifier: 'me-1', created: 1 },
      ]);
    });
    expect(screen.getByTestId('qortal')).not.toHaveAttribute('data-rev-ring');
    expect(screen.getByTestId('wrapped')).not.toHaveAttribute('data-rev-ring');
  });
});

describe('Tapping a ringed avatar', () => {
  function setup() {
    const store = createStore();
    store.set(revSeenAtom, { 'me-1': 1 });
    store.set(addOwnPendingRevsAtom, [
      { name: 'me', identifier: 'me-1', created: 1 },
    ]);
    const rowClick = vi.fn();
    render(
      <Provider store={store}>
        <div onClick={rowClick}>
          <QortalAvatar name="me" revRingTap data-testid="tappable" />
          <QortalAvatar name="me" data-testid="still" />
          <WithRevRing name="me">
            <Avatar data-testid="listed">M</Avatar>
          </WithRevRing>
          <WithRevRing name="me" tap={false}>
            <Avatar data-testid="picker">M</Avatar>
          </WithRevRing>
        </div>
      </Provider>
    );
    return { store, rowClick };
  }

  it('plays their Revs again, even once watched, instead of the row', () => {
    const { store, rowClick } = setup();
    fireEvent.click(screen.getByTestId('tappable'));
    expect(store.get(revViewerAtom)?.people[0].name).toBe('me');
    expect(rowClick).not.toHaveBeenCalled();

    store.set(revViewerAtom, null);
    fireEvent.click(screen.getByTestId('listed'));
    expect(store.get(revViewerAtom)?.people[0].name).toBe('me');
    expect(rowClick).not.toHaveBeenCalled();
  });

  it('leaves avatars that are part of something else alone', () => {
    const { store, rowClick } = setup();
    fireEvent.click(screen.getByTestId('still'));
    fireEvent.click(screen.getByTestId('picker'));
    expect(store.get(revViewerAtom)).toBeNull();
    expect(rowClick).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('picker')).toHaveAttribute(
      'data-rev-ring',
      'seen'
    );
  });
});
