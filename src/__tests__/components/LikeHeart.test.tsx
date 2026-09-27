import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LikeHeart } from '../../components/LikeHeart';

describe('LikeHeart', () => {
  it('jumps only after a new like is accepted', () => {
    const view = render(<LikeHeart liked={false} burst={0} />);
    expect(screen.getByTestId('like-heart')).not.toHaveAttribute('data-burst');

    view.rerender(<LikeHeart liked burst={1} />);
    const heart = screen.getByTestId('like-heart');
    expect(heart).toHaveAttribute('data-burst', 'true');
    expect(heart).toHaveStyle({
      animation: 'torqLikePop 460ms cubic-bezier(0.2, 0.85, 0.2, 1)',
    });
  });

  it('fades the filled heart when the like is removed', () => {
    const view = render(<LikeHeart liked burst={0} />);
    view.rerender(<LikeHeart liked={false} burst={0} />);
    expect(screen.getByTestId('like-heart')).toHaveAttribute('data-release', 'true');
  });

  it('stays still when a post is already liked', () => {
    render(<LikeHeart liked burst={0} />);
    expect(screen.getByTestId('like-heart')).not.toHaveAttribute('data-burst');
  });
});
