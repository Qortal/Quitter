import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);
import {
  REV_COMPOSE_PATH,
  toRevComposeFile,
} from '../../state/global/revCompose';
import { parseRevLinkPath } from '../../utils/revQdn';

describe('revCompose', () => {
  it('keeps the compose link apart from Rev links', () => {
    expect(REV_COMPOSE_PATH).toBe('/rev/new');
    expect(parseRevLinkPath(REV_COMPOSE_PATH)).toBeNull();
    expect(parseRevLinkPath('/rev/new/')).toBeNull();
    expect(parseRevLinkPath('/rev/alice/abc')).toEqual({
      kind: 'rev',
      name: 'alice',
      identifier: 'abc',
    });
  });

  it('takes photos and videos only', () => {
    const photo = new File(['p'], 'sunset.jpg', { type: 'image/jpeg' });
    expect(toRevComposeFile(photo)).toBe(photo);

    const video = toRevComposeFile(new Blob(['v'], { type: 'video/mp4' }));
    expect(video).toBeInstanceOf(File);
    expect(video?.name).toBe('shared.mp4');
    expect(video?.type).toBe('video/mp4');

    expect(
      toRevComposeFile(new Blob(['t'], { type: 'text/plain' }))
    ).toBeNull();
    expect(toRevComposeFile('qortal://x')).toBeNull();

    // A share without a type: the editor tells photos and videos by name.
    const untyped = new File(['p'], 'IMG_1234.jpg', { type: '' });
    expect(toRevComposeFile(untyped)).toBe(untyped);
    expect(toRevComposeFile(new Blob(['p']))).toBeNull();
    expect(toRevComposeFile(null)).toBeNull();
  });
});
