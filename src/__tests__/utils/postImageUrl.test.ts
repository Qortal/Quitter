import { describe, expect, it } from 'vitest';
import {
  postImageDisplayUrl,
  postImageDisplayUrls,
} from '../../utils/postImageUrl';

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('postImageDisplayUrl', () => {
  it('wraps raw base64 and leaves URLs alone', () => {
    expect(postImageDisplayUrl({ src: PNG })).toBe(
      `data:image/png;base64,${PNG}`
    );
    expect(postImageDisplayUrl(PNG)).toBe(`data:image/png;base64,${PNG}`);
    expect(postImageDisplayUrl({ src: 'data:image/webp;base64,abc' })).toBe(
      'data:image/webp;base64,abc'
    );
    expect(postImageDisplayUrl({ src: 'blob:http://local/photo' })).toBe(
      'blob:http://local/photo'
    );
    expect(postImageDisplayUrl({ url: '/arbitrary/IMAGE/alice/pic' })).toBe(
      '/arbitrary/IMAGE/alice/pic'
    );
  });

  it('wraps JPEG base64 even though it starts with a slash', () => {
    const jpeg = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD';
    expect(postImageDisplayUrl({ src: jpeg })).toBe(
      `data:image/jpeg;base64,${jpeg}`
    );
    expect(postImageDisplayUrl(jpeg)).toBe(`data:image/jpeg;base64,${jpeg}`);
  });

  it('builds a QDN image URL from a resource reference', () => {
    expect(
      postImageDisplayUrl({
        name: 'alice',
        identifier: 'pic 1',
        service: 'IMAGE',
      })
    ).toBe('/arbitrary/IMAGE/alice/pic%201');
  });

  it('drops images that have no source', () => {
    expect(postImageDisplayUrls([{ src: '' }, { src: PNG }, {}])).toEqual([
      `data:image/png;base64,${PNG}`,
    ]);
  });
});
