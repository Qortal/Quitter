import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const loadMessage = vi.fn();

vi.mock('qapp-core', () => ({
  hashWordWithoutPublicSalt: async () => '',
  objectToBase64: async () => '',
}));

vi.mock('../../utils/qtubeStats', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/qtubeStats')>()),
  loadQTubeSuperLikeMessage: (...args: unknown[]) => loadMessage(...args),
}));
vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => null,
}));
vi.mock('../../components/QortalDisplayName', () => ({
  QortalDisplayName: ({ name }: { name: string }) => <>{name}</>,
}));

import {
  QTubeLikersTooltip,
  QTubeSuperLikersTooltip,
} from '../../components/QTubeReactionsTooltip';

describe('Q-Tube reaction tooltips', () => {
  it('lists who liked on hover', async () => {
    render(
      <QTubeLikersTooltip hint="Like on Q-Tube" likers={['Ada', 'Bob']} capped>
        <button type="button">3 likes</button>
      </QTubeLikersTooltip>
    );
    fireEvent.mouseOver(screen.getByRole('button', { name: '3 likes' }));
    expect(await screen.findByText('Liked by')).toBeInTheDocument();
    expect(screen.getByText('Ada')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('and more on Q-Tube')).toBeInTheDocument();
  });

  it('shows who SuperLiked, the amount, and the message', async () => {
    loadMessage.mockResolvedValueOnce('Great talk!').mockResolvedValueOnce('');
    render(
      <QTubeSuperLikersTooltip
        hint="Send the creator a QORT tip with a message"
        superLikers={[
          { name: 'Fan', identifier: 'sl-1', amount: 10 },
          { name: 'Quiet', identifier: 'sl-2', amount: 2.5 },
          { name: 'Me', identifier: '', amount: 1, message: 'Mine' },
        ]}
      >
        <button type="button">3 SuperLikes</button>
      </QTubeSuperLikersTooltip>
    );
    fireEvent.mouseOver(screen.getByRole('button', { name: '3 SuperLikes' }));
    expect(await screen.findByText('SuperLiked by')).toBeInTheDocument();
    expect(screen.getByText('10 QORT')).toBeInTheDocument();
    expect(screen.getByText('2.5 QORT')).toBeInTheDocument();
    expect(await screen.findByText('Great talk!')).toBeInTheDocument();
    expect(screen.getByText('Mine')).toBeInTheDocument();
    expect(loadMessage).toHaveBeenCalledWith('Fan', 'sl-1');
    expect(loadMessage).toHaveBeenCalledWith('Quiet', 'sl-2');
    expect(loadMessage).toHaveBeenCalledTimes(2);
    expect(screen.getAllByTestId('qtube-superliker')).toHaveLength(3);
  });

  it('shows only the hint when nobody has reacted yet', async () => {
    render(
      <QTubeSuperLikersTooltip hint="Send a tip" superLikers={[]}>
        <button type="button">SuperLike</button>
      </QTubeSuperLikersTooltip>
    );
    fireEvent.mouseOver(screen.getByRole('button', { name: 'SuperLike' }));
    expect(await screen.findByText('Send a tip')).toBeInTheDocument();
    expect(screen.queryByText('SuperLiked by')).toBeNull();
  });
});
