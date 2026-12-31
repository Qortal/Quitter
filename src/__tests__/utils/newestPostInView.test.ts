import { describe, expect, it } from 'vitest';
import {
  NEWEST_POST_SLACK_PX,
  newestPostInView,
} from '../../utils/newestPostInView';

describe('newestPostInView', () => {
  it('counts the top of the feed as seen', () => {
    // The composer and the filter sit between the header and the posts.
    expect(
      newestPostInView({ listTop: 650, headerBottom: 300, viewport: 1250 })
    ).toBe(true);
  });

  it('allows a few pixels under the header', () => {
    expect(
      newestPostInView({
        listTop: 300 - NEWEST_POST_SLACK_PX,
        headerBottom: 300,
        viewport: 1250,
      })
    ).toBe(true);
  });

  it('does not count a feed scrolled into its posts', () => {
    expect(
      newestPostInView({ listTop: -2400, headerBottom: 300, viewport: 1250 })
    ).toBe(false);
    expect(
      newestPostInView({ listTop: 200, headerBottom: 300, viewport: 1250 })
    ).toBe(false);
  });

  it('measures from the top of the screen when the header has slid away', () => {
    expect(
      newestPostInView({ listTop: 10, headerBottom: -60, viewport: 800 })
    ).toBe(true);
  });

  it('does not count a list still below the screen', () => {
    expect(
      newestPostInView({ listTop: 900, headerBottom: 70, viewport: 800 })
    ).toBe(false);
  });
});
