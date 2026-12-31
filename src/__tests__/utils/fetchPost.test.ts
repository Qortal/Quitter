import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  objectToBase64: vi.fn(),
  EnumCollisionStrength: { HIGH: 14, LOW: 8 },
  QortalMetadata: {},
}));

import { decodeFetchedPost } from '../../utils/postQdn';

describe('decodeFetchedPost', () => {
  it('accepts Hub objects and JSON or base64 payloads', () => {
    const post = { text: 'Hello', timestamp: 1, name: 'alice' };
    expect(decodeFetchedPost(post)).toEqual(post);
    expect(decodeFetchedPost(JSON.stringify(post))).toEqual(post);
    expect(
      decodeFetchedPost(
        btoa(unescape(encodeURIComponent(JSON.stringify(post))))
      )
    ).toEqual(post);
    expect(decodeFetchedPost(null)).toBeNull();
    expect(decodeFetchedPost({ identifier: 'no-text' })).toBeNull();
  });
});
